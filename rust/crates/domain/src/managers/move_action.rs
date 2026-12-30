use alloc::{format, sync::Arc, vec, vec::Vec};

use crate::{
    commands::MoveStep,
    controllers::dodge_controller::{attempt_dodge, calculate_dodge_modifiers, leaving_marker},
    events::{DodgeStep, Event, PlayerMoved, PlayerStepHeld, PlayerStepStarted},
    game::{Flow, Match, fault},
    ids::PlayerId,
    inducements::{
        match_inducements::{OfferMeasureArgs, banana_skin_team, offer_measure, trapdoor_opens},
        souvenir_modifiers::{SouvenirRoll, souvenir_modifier},
    },
    kickoff::drive_effects::with_drive_modifiers,
    managers::movement_shared::{
        DiveIntoVacatedArgs, FallOverArgs, dive_into_vacated, drop_through_trapdoor, fall_over,
        finish_if_spent, held_in_square, hold, movement_used, park, roll_rush, run_first,
        stand_to_move, wait_until_idle,
    },
    operations::{
        armour_operation::ArmourFall,
        bounce_operation::{Bounce, ball_placed, bounce},
        pickup_operation::{Pickup, pickup},
    },
    rolls::{Check, Checked},
    rules::{
        balls::{ball_at, ball_on_square, may_take_ball, place_ball},
        barricades::{
            Crossing, CrossingAtArgs, RECKLESS_CROSSING_TARGET, SAFE_CROSSING_EXTRA, crossing_at,
            step_square,
        },
        secure_ball::is_securing_ball,
        steady_footing::steady_footing_saves,
    },
    skills::{
        contexts::{DodgeDeclaredContext, DodgeResolvedContext},
        folds::{
            Involved, adjacent_standing_of, fold_dodge_declared, fold_dodge_resolved,
            fold_dodge_succeeded, gather_participants,
        },
        rerolls::{WithRerollOfferArgs, with_reroll_offer},
    },
    square::Square,
    state::{
        inducements::Measure,
        player::Player,
        questions::RollKind,
        turn::BallId,
        words::{Phase, Status},
    },
    validators::movement_validator::{ValidatePathArgs, validate_path},
};

const SCORE_RUN_MS: u32 = 3_500;
const SCORE_STEP_MS: u32 = 200;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum MoveEnd {
    Walked,
    Failed,
    FailedPickup,
    HeldFast,
    SecuredBall,
    FellThrough,
    Slipped,
    Scored,
}

struct MoveRun {
    player: PlayerId,
    ma: i32,
    opponents: Vec<PlayerId>,
    pre_used: i32,
    steps_taken: i32,
    current: Square,
    completed_path: Vec<Square>,
    ball: Option<BallId>,
    ball_from: Option<Square>,
    ball_join_step: usize,
    dodge: Option<DodgeStep>,
    spill: Option<bool>,
    shown_steps: usize,
    shown_from: Square,
}

pub fn move_player(m: &mut Match, player: PlayerId, path: &[MoveStep]) -> Flow {
    park(m, |m| {
        let opponents = prepare_move(m, player, path)?;
        if m.player(player)?.is(Status::Prone) && !stand_to_move(m, player)? {
            return Ok(());
        }
        let mut run = begin_route(m, player, opponents)?;
        let end = walk_path(m, &mut run, path)?;
        finish_move(m, &mut run, end)
    })
}

fn prepare_move(m: &mut Match, player: PlayerId, path: &[MoveStep]) -> Flow<Vec<PlayerId>> {
    if held_in_square(m, player)? {
        return fault("Cannot move");
    }
    let mover = m.player(player)?;
    let Some(start) = mover.at else {
        return fault("Cannot read properties of undefined (reading 'x')");
    };
    let rivals: Vec<&Player> = m
        .opponents_of(mover.team)
        .filter(|rival| rival.at.is_some())
        .collect();
    let teammates: Vec<&Player> = m.teammates_of(player).collect();
    let first = MoveStep {
        x: start.column(),
        y: start.row(),
        reckless: None,
    };
    let whole: Vec<MoveStep> = core::iter::once(first)
        .chain(path.iter().cloned())
        .collect();
    let checked = validate_path(
        &m.format,
        ValidatePathArgs {
            player: &with_drive_modifiers(m, mover),
            path: &whole,
            opponents: &rivals,
            teammates: &teammates,
            movement_used: movement_used(m, player),
        },
    );
    if !checked.valid {
        return fault("Invalid Move");
    }
    Ok(rivals
        .iter()
        .filter(|rival| rival.is(Status::Active))
        .map(|rival| rival.id)
        .collect())
}

fn begin_route(m: &Match, player: PlayerId, opponents: Vec<PlayerId>) -> Flow<MoveRun> {
    let mover = m.player(player)?;
    let Some(current) = mover.at else {
        return fault("Player not found!");
    };
    let ball = ball_at(m, current);
    Ok(MoveRun {
        player,
        ma: i32::from(with_drive_modifiers(m, mover).stats.ma),
        opponents,
        pre_used: movement_used(m, player),
        steps_taken: 0,
        current,
        completed_path: Vec::new(),
        ball,
        ball_from: ball.map(|_| current),
        ball_join_step: 0,
        dodge: None,
        spill: None,
        shown_steps: 0,
        shown_from: current,
    })
}

impl MoveRun {
    const fn used(&self) -> i32 {
        self.pre_used.saturating_add(self.steps_taken)
    }

    fn rivals<'a>(&self, m: &'a Match) -> Vec<&'a Player> {
        self.opponents
            .iter()
            .filter_map(|&rival| m.find(rival))
            .collect()
    }

    fn walk(&mut self) -> PlayerMoved {
        let steps: Vec<Square> = self
            .completed_path
            .iter()
            .skip(self.shown_steps)
            .copied()
            .collect();
        let is_carried = self.ball_from.is_some() && self.ball_join_step <= self.shown_steps;
        let piece = PlayerMoved {
            dodge: self.dodge.take(),
            spill: self.spill.take(),
            ball_from: is_carried.then_some(self.shown_from),
            ball_path: is_carried.then(|| steps.clone()),
            ..PlayerMoved::along(self.player, (self.shown_from, self.current), steps)
        };
        self.shown_steps = self.completed_path.len();
        self.shown_from = self.current;
        piece
    }

    fn show_walk(&mut self, m: &mut Match) -> Flow {
        if self.completed_path.len() > self.shown_steps {
            m.emit(Event::PlayerMoved(self.walk()))?;
        }
        Ok(())
    }

    fn enter_square(&mut self, m: &mut Match, step: Square) -> Flow {
        self.steps_taken += 1;
        self.current = step;
        m.player_mut(self.player)?.at = Some(step);
        self.completed_path.push(step);
        Ok(())
    }

    fn vacated_markers(&self, m: &Match) -> Vec<PlayerId> {
        gather_participants(
            m,
            Involved {
                actor: self.player,
                target: None,
                others: &adjacent_standing_of(m, self.current, &self.opponents),
            },
        )
    }
}

fn walk_path(m: &mut Match, run: &mut MoveRun, path: &[MoveStep]) -> Flow<MoveEnd> {
    for step in path {
        if let Some(end) = take_step(m, run, step)? {
            return Ok(end);
        }
    }
    Ok(MoveEnd::Walked)
}

fn take_step(m: &mut Match, run: &mut MoveRun, step: &MoveStep) -> Flow<Option<MoveEnd>> {
    let square = step_square(step);
    let crossing = crossing_at(
        &m.format,
        CrossingAtArgs {
            from: run.current,
            step,
            used: run.used(),
            ma: run.ma,
        },
    );
    if !rush_through(m, run, square)? {
        return Ok(Some(MoveEnd::Failed));
    }
    if let Some(end) = slip_away(m, run, square)? {
        return Ok(Some(end));
    }
    run.enter_square(m, square)?;
    if !cross_over(m, run, crossing)? {
        return Ok(Some(MoveEnd::Failed));
    }
    if trapdoor_opens(m, run.player, square)? {
        return Ok(Some(MoveEnd::FellThrough));
    }
    if is_banana_skin_thrown(m, run)? {
        return Ok(Some(MoveEnd::Slipped));
    }
    arrive(m, run)
}

fn start_step(m: &mut Match, run: &MoveRun, to: Square) -> Flow {
    m.emit(Event::PlayerStepStarted(PlayerStepStarted {
        player: run.player,
        to,
    }))
}

fn rush_through(m: &mut Match, run: &mut MoveRun, square: Square) -> Flow<bool> {
    let rush = run.used() + 1 - run.ma;
    if rush <= 0 {
        return Ok(true);
    }
    run.show_walk(m)?;
    start_step(m, run, square)?;
    if roll_rush(m, run.player, rush)?.success || steady_footing_saves(m, run.player)? {
        return Ok(true);
    }
    run.spill = Some(true);
    run.steps_taken += 1;
    run.completed_path.push(square);
    fall_into(
        m,
        run,
        Fall {
            square,
            slip: ArmourFall::Rush,
            reason: "Failed Rush",
        },
    )?;
    Ok(false)
}

#[derive(Clone, Copy)]
struct Fall {
    square: Square,
    slip: ArmourFall,
    reason: &'static str,
}

fn fall_into(m: &mut Match, run: &mut MoveRun, fall: Fall) -> Flow {
    let Fall {
        square,
        slip,
        reason,
    } = fall;
    run.current = square;
    let faller = m.player_mut(run.player)?;
    faller.at = Some(square);
    faller.status = Status::Prone;
    run.show_walk(m)?;
    fall_over(
        m,
        FallOverArgs {
            player: run.player,
            square,
            carried: run.ball,
            slip: Some(slip),
            reason,
        },
    )
}

fn dodge_declared_context(m: &Match, run: &MoveRun, to: Square) -> DodgeDeclaredContext {
    let marking_penalty = calculate_dodge_modifiers(to, &run.rivals(m));
    DodgeDeclaredContext {
        player: run.player,
        from: run.current,
        to,
        modifiers: marking_penalty + souvenir_modifier(m, run.player, SouvenirRoll::Dodge),
        marking_penalty,
        skill_reroll_allowed: true,
        escape_cancelled: false,
        triggers: Vec::new(),
    }
}

fn slip_away(m: &mut Match, run: &mut MoveRun, square: Square) -> Flow<Option<MoveEnd>> {
    let Some(marker) = leaving_marker(run.current, square, &run.rivals(m)).map(|marker| marker.id)
    else {
        return Ok(None);
    };
    run.show_walk(m)?;
    let mut ctx = dodge_declared_context(m, run, square);
    let near = [run.current, square]
        .map(|at| adjacent_standing_of(m, at, &run.opponents))
        .concat();
    fold_dodge_declared(
        m,
        &gather_participants(
            m,
            Involved {
                actor: run.player,
                target: None,
                others: &near,
            },
        ),
        &mut ctx,
    )?;
    m.announce(core::mem::take(&mut ctx.triggers))?;
    if ctx.escape_cancelled {
        m.emit(Event::PlayerStepHeld(PlayerStepHeld { player: run.player }))?;
        return Ok(Some(MoveEnd::HeldFast));
    }
    start_step(m, run, square)?;
    let mut resolved = roll_dodge(m, &ctx)?;
    resolve_dodge(m, run, &mut resolved)?;
    run.dodge = Some(DodgeStep {
        marker,
        failed: false,
    });
    dive_into_vacated(
        m,
        DiveIntoVacatedArgs {
            diver: resolved.prone_in_vacated,
            mover: run.player,
            vacated: run.current,
            landing: square,
        },
    )?;
    if !resolved.success && !steady_footing_saves(m, run.player)? {
        run.dodge = Some(DodgeStep {
            marker,
            failed: true,
        });
        return fall_on_dodge(m, run, square).map(Some);
    }
    shadow_follow(m, &resolved)?;
    Ok(None)
}

fn roll_dodge(m: &mut Match, ctx: &DodgeDeclaredContext) -> Flow<DodgeResolvedContext> {
    let DodgeDeclaredContext {
        player,
        from,
        to,
        modifiers,
        skill_reroll_allowed,
        ..
    } = *ctx;
    let mut target = 0;
    let mut roll = |m: &mut Match| {
        let dodge = attempt_dodge(m, player, modifiers)?;
        target = dodge.target;
        Ok(dodge.check)
    };
    let offer = WithRerollOfferArgs::of(player, RollKind::Dodge, &mut roll);
    let Checked {
        success,
        roll: natural_roll,
        ..
    } = with_reroll_offer(
        m,
        WithRerollOfferArgs {
            is_skill_allowed: skill_reroll_allowed,
            ..offer
        },
    )?;
    Ok(DodgeResolvedContext {
        player,
        from,
        to,
        natural_roll,
        target,
        modifiers,
        success,
        prone_in_vacated: None,
        follow_into: None,
        triggers: Vec::new(),
    })
}

fn resolve_dodge(m: &mut Match, run: &MoveRun, resolved: &mut DodgeResolvedContext) -> Flow {
    fold_dodge_resolved(m, &run.vacated_markers(m), resolved)?;
    if resolved.success {
        fold_dodge_succeeded(m, &run.vacated_markers(m), resolved)?;
    }
    m.announce(core::mem::take(&mut resolved.triggers))
}

fn fall_on_dodge(m: &mut Match, run: &mut MoveRun, square: Square) -> Flow<MoveEnd> {
    let slip = ArmourFall::Dodge {
        vacated_square: run.current,
    };
    run.completed_path.push(square);
    fall_into(
        m,
        run,
        Fall {
            square,
            slip,
            reason: "Failed Dodge",
        },
    )?;
    Ok(MoveEnd::Failed)
}

fn shadow_follow(m: &mut Match, resolved: &DodgeResolvedContext) -> Flow {
    let Some(shadower) = resolved.follow_into else {
        return Ok(());
    };
    let into = resolved.from;
    let Some(from) = m.player(shadower)?.at else {
        return Ok(());
    };
    m.player_mut(shadower)?.at = Some(into);
    m.emit(Event::PlayerMoved(PlayerMoved::along(
        shadower,
        (from, into),
        vec![from, into],
    )))
}

fn cross_over(m: &mut Match, run: &mut MoveRun, crossing: Option<Crossing>) -> Flow<bool> {
    match crossing {
        None => return Ok(true),
        Some(Crossing::Safe) => {
            run.steps_taken += SAFE_CROSSING_EXTRA;
            return Ok(true);
        }
        Some(Crossing::Reckless) => {}
    }
    carry_along(m, run)?;
    if is_barricade_cleared(m, run)? {
        return Ok(true);
    }
    let slip = ArmourFall::Barricade;
    fall_into(
        m,
        run,
        Fall {
            square: run.current,
            slip,
            reason: "Fell over a Barricade",
        },
    )?;
    Ok(false)
}

fn carry_along(m: &mut Match, run: &MoveRun) -> Flow {
    match run.ball {
        Some(ball) => m.place_ball(ball, run.current),
        None => Ok(()),
    }
}

fn is_barricade_cleared(m: &mut Match, run: &mut MoveRun) -> Flow<bool> {
    run.show_walk(m)?;
    let card = Arc::clone(&m.player(run.player)?.card);
    let mut roll = |m: &mut Match| {
        m.roll_skill_check(Check {
            reason: "Reckless Barricade",
            target: RECKLESS_CROSSING_TARGET,
            modifier: 0,
            player: Some(&card.name),
            team: None,
        })
    };
    let offer = WithRerollOfferArgs::of(run.player, RollKind::Barricade, &mut roll);
    Ok(with_reroll_offer(m, offer)?.success || steady_footing_saves(m, run.player)?)
}

fn is_banana_skin_thrown(m: &mut Match, run: &mut MoveRun) -> Flow<bool> {
    let Some(team) = banana_skin_team(m, run.current, &run.rivals(m)) else {
        return Ok(false);
    };
    run.show_walk(m)?;
    let name = m.player(run.player)?.name();
    let prompt =
        format!("{name} steps into your Tackle Zone — throw down the Discarded Banana Skin?");
    let measure = Measure::DiscardedBananaSkin;
    if !offer_measure(
        m,
        OfferMeasureArgs {
            team,
            player: run.player,
            measure,
            prompt,
        },
    )? {
        return Ok(false);
    }
    carry_along(m, run)?;
    Ok(true)
}

fn arrive(m: &mut Match, run: &mut MoveRun) -> Flow<Option<MoveEnd>> {
    let is_due = is_pickup_due(m, run)?;
    if is_due && !hold(m, |m| pickup(m, Pickup { player: run.player }))? {
        run.ball = None;
        return Ok(Some(MoveEnd::FailedPickup));
    }
    let is_secured = is_due && does_take_and_secure(m, run)?;
    if is_due && m.phase == Phase::Touchdown {
        run_first(m)?;
        carry_ball(m, run)?;
        wait_until_idle(m)?;
        return Ok(Some(MoveEnd::Scored));
    }
    if carry_ball(m, run)? {
        if m.phase == Phase::Touchdown {
            run_first(m)?;
        }
        return Ok(Some(MoveEnd::Scored));
    }
    Ok(is_secured.then_some(MoveEnd::SecuredBall))
}

fn is_pickup_due(m: &mut Match, run: &mut MoveRun) -> Flow<bool> {
    let Some(lying) = ball_at(m, run.current).filter(|_| run.ball.is_none()) else {
        return Ok(false);
    };
    if !may_take_ball(m, m.player(run.player)?, lying) {
        knock_aside(m, run, lying)?;
        return Ok(false);
    }
    run.show_walk(m)?;
    Ok(true)
}

fn does_take_and_secure(m: &mut Match, run: &mut MoveRun) -> Flow<bool> {
    let here = Some(run.current);
    run.ball = (0..)
        .zip(&m.balls)
        .find(|(_, slot)| slot.at == here)
        .map(|(ball, _)| ball);
    let Some(ball) = run.ball else {
        return Ok(false);
    };
    place_ball(m, ball, here)?;
    run.ball_from = here;
    run.ball_join_step = run.completed_path.len();
    Ok(is_securing_ball(m, run.player))
}

fn knock_aside(m: &mut Match, run: &mut MoveRun, other: BallId) -> Flow {
    run.show_walk(m)?;
    let aside = Bounce {
        ball: Some(other),
        bounces: Some(1),
        ..Bounce::at(run.current)
    };
    hold(m, |m| m.add(move |m| bounce(m, aside)))?;
    wait_until_idle(m)
}

fn carry_ball(m: &mut Match, run: &mut MoveRun) -> Flow<bool> {
    let Some(carried) = run.ball else {
        return Ok(false);
    };
    let lying = ball_at(m, run.current);
    place_ball(m, carried, Some(run.current))?;
    if let Some(other) = lying.filter(|&lying| lying != carried) {
        knock_aside(m, run, other)?;
    }
    m.emit(ball_placed(run.current))?;
    if !m.frame(m.player(run.player)?.team)?.scores_at(run.current) {
        return Ok(false);
    }
    m.player_mut(run.player)?.at = Some(run.current);
    m.turn.movement_used.set(run.player, run.used());
    if m.format.rules.format.is_scored_in_points {
        score_and_walk_on(m, run)?;
        return Ok(false);
    }
    let presentation_id = Some(m.next_presentation("score-run"));
    m.emit(Event::PlayerMoved(PlayerMoved {
        presentation_id,
        ..run.walk()
    }))?;
    m.await_presentation(score_run_ms(run));
    hold(m, |m| m.add_touchdown(run.player))?;
    Ok(true)
}

fn score_run_ms(run: &MoveRun) -> u32 {
    let steps = u32::try_from(run.completed_path.len()).unwrap_or(0);
    SCORE_RUN_MS.saturating_add(steps.saturating_mul(SCORE_STEP_MS))
}

fn score_and_walk_on(m: &mut Match, run: &mut MoveRun) -> Flow {
    run.show_walk(m)?;
    hold(m, |m| m.add_touchdown(run.player))?;
    wait_until_idle(m)?;
    run.ball = ball_at(m, run.current);
    if run.ball.is_none() {
        run.ball_from = None;
    }
    Ok(())
}

fn finish_move(m: &mut Match, run: &mut MoveRun, end: MoveEnd) -> Flow {
    if end == MoveEnd::Scored {
        return Ok(());
    }
    let player = run.player;
    m.player_mut(player)?.at = Some(run.current);
    m.turn.movement_used.set(player, run.used());
    run.show_walk(m)?;
    match end {
        MoveEnd::FellThrough => drop_through_trapdoor(m, player, run.ball),
        MoveEnd::Slipped => slip_over(m, run),
        MoveEnd::HeldFast | MoveEnd::SecuredBall => m.finish_activation(player),
        MoveEnd::FailedPickup => {
            finish_if_spent(m, player)?;
            run_first(m)
        }
        MoveEnd::Walked | MoveEnd::Failed | MoveEnd::Scored => finish_if_spent(m, player),
    }
}

fn slip_over(m: &mut Match, run: &MoveRun) -> Flow {
    m.player_mut(run.player)?.status = Status::Prone;
    m.emit_status(run.player)?;
    let square = run.current;
    if ball_on_square(m, square) {
        hold(m, |m| m.add_next(move |m| bounce(m, Bounce::at(square))))?;
    }
    if run.ball.is_none() {
        m.finish_activation(run.player)
    } else {
        m.trigger_turnover("Slipped on a Banana Skin")
    }
}
