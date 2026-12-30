use alloc::{boxed::Box, format, sync::Arc, vec, vec::Vec};

use crate::{
    events::{Event, PlayerKnockedDown, PlayerMoved, PlayerStoodUp},
    game::{Flow, Halt, Match, Task},
    ids::PlayerId,
    inducements::match_inducements::rush_modifier,
    kickoff::{ball_conditions::carrier_may_pass, drive_effects::with_drive_modifiers},
    operations::{
        armour_operation::{Armour, ArmourFall, armour},
        bounce_operation::{Bounce, bounce, drop_from},
        crowd_injury_operation::{CrowdFall, CrowdInjury, Trapdoor, fall_while_walking},
        in_order_operation::in_order,
    },
    rolls::{Check, Checked},
    rules::{
        action_availability::{ActsFromHereArgs, acts_from_here},
        balls::{ball_at, ground_ball},
    },
    skills::{
        contexts::{RushDeclaredContext, StandUpRollContext},
        folds::{fold_rush_declared, fold_stand_up_roll},
        movement::{STAND_UP_TARGET, move_allowance, stand_up_cost},
        rerolls::{WithRerollOfferArgs, with_reroll_offer},
    },
    square::Square,
    state::{
        player::Player,
        questions::RollKind,
        turn::BallId,
        words::{Action, ConditionKind, Status},
    },
};

const EASY_RISER_MA: i32 = 3;

pub fn hold<T>(m: &mut Match, work: impl FnOnce(&mut Match) -> Flow<T>) -> Flow<T> {
    let was_running = core::mem::replace(&mut m.work.is_running, true);
    let outcome = work(m);
    m.work.is_running = was_running || !m.work.queue.is_empty();
    outcome
}

pub fn park(m: &mut Match, work: impl FnOnce(&mut Match) -> Flow) -> Flow {
    let was_running = m.work.is_running;
    let outcome = work(m);
    m.work.is_running = was_running;
    outcome
}

pub fn run_first(m: &mut Match) -> Flow {
    let Some(task) = m.work.queue.pop_front() else {
        return Ok(());
    };
    match hold(m, task) {
        Err(Halt::Fault(message)) => {
            m.faults.push(message);
            m.clear_queue();
            Ok(())
        }
        outcome => outcome,
    }
}

pub fn wait_until_idle(m: &mut Match) -> Flow {
    m.work.is_running = false;
    m.add(|_| Ok(()))
}

#[must_use]
pub fn movement_used(m: &Match, player: PlayerId) -> i32 {
    m.turn.movement_used.count(player)
}

#[must_use]
pub(crate) fn is_held_fast(player: &Player) -> bool {
    player.has_condition(ConditionKind::Rooted) || player.has_condition(ConditionKind::Chomped)
}

pub fn held_in_square(m: &mut Match, player: PlayerId) -> Flow<bool> {
    let held = m.player(player)?;
    if !is_held_fast(held) {
        return Ok(false);
    }
    let notice = format!("{} cannot leave their square!", held.name());
    m.emit(Event::Notification(notice))?;
    Ok(true)
}

impl PlayerMoved {
    #[must_use]
    pub const fn along(player: PlayerId, (from, to): (Square, Square), path: Vec<Square>) -> Self {
        Self {
            player,
            from,
            to,
            path: Some(path),
            follow_up: None,
            awaits_follow_up: None,
            pushed: None,
            ball_from: None,
            ball_path: None,
            thrown: None,
            jumped: None,
            dodge: None,
            spill: None,
            presentation_id: None,
        }
    }
}

fn roll_to_stand(m: &mut Match, player: PlayerId, ma: i32) -> Flow<bool> {
    if ma >= EASY_RISER_MA {
        return Ok(true);
    }
    let mut ctx = StandUpRollContext {
        player,
        modifiers: 0,
        triggers: Vec::new(),
    };
    fold_stand_up_roll(m, &[player], &mut ctx)?;
    m.announce(ctx.triggers)?;
    let card = Arc::clone(&m.player(player)?.card);
    let check = Check {
        reason: "Stand Up",
        target: STAND_UP_TARGET,
        modifier: ctx.modifiers,
        player: Some(&card.name),
        team: None,
    };
    Ok(m.roll_skill_check(check)?.success)
}

fn action_continues(m: &Match, player: &Player) -> bool {
    let active = m.active_as(player.id);
    let Some(action) = active.and_then(|active| active.action) else {
        return false;
    };
    if action == Action::Pass && !carrier_may_pass(m) {
        return false;
    }
    let opponents: Vec<&Player> = m.opponents_of(player.team).collect();
    let teammates: Vec<&Player> = m
        .squad(player.team)
        .filter(|mate| mate.id != player.id)
        .collect();
    acts_from_here(
        &m.format,
        action,
        ActsFromHereArgs {
            player,
            ball_position: ground_ball(m),
            opponents: &opponents,
            teammates: &teammates,
        },
    )
}

pub fn finish_if_spent(m: &mut Match, player: PlayerId) -> Flow {
    let mover = m.player(player)?;
    let allowance = move_allowance(&with_drive_modifiers(m, mover));
    if movement_used(m, player) < allowance || action_continues(m, mover) {
        return Ok(());
    }
    m.finish_activation(player)
}

pub fn stand_to_move(m: &mut Match, player: PlayerId) -> Flow<bool> {
    let view = with_drive_modifiers(m, m.player(player)?);
    let (cost, ma) = (stand_up_cost(&view), i32::from(view.stats.ma));
    let used = movement_used(m, player) + cost;
    let has_stood = roll_to_stand(m, player, ma)?;
    m.turn.movement_used.set(player, used);
    if has_stood {
        rise(m, player, cost)?;
    } else {
        m.finish_activation(player)?;
    }
    Ok(has_stood)
}

pub fn rise(m: &mut Match, player: PlayerId, cost: i32) -> Flow {
    m.player_mut(player)?.status = Status::Active;
    m.emit(Event::PlayerStoodUp(PlayerStoodUp { player, cost }))?;
    m.emit_status(player)
}

pub fn roll_rush(m: &mut Match, player: PlayerId, rush: i32) -> Flow<Checked> {
    let runner = m.player(player)?;
    let card = Arc::clone(&runner.card);
    let mut ctx = RushDeclaredContext {
        player,
        rush,
        modifiers: rush_modifier(m, runner),
        triggers: Vec::new(),
    };
    fold_rush_declared(m, &[player], &mut ctx)?;
    m.announce(ctx.triggers)?;
    let (target, modifier) = (m.format.rules.rush_target, ctx.modifiers);
    let mut roll = |m: &mut Match| {
        m.roll_skill_check(Check {
            reason: "Rush",
            target,
            modifier,
            player: Some(&card.name),
            team: None,
        })
    };
    with_reroll_offer(
        m,
        WithRerollOfferArgs::of(player, RollKind::Rush, &mut roll),
    )
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct FallOverArgs {
    pub player: PlayerId,
    pub square: Square,
    pub carried: Option<BallId>,
    pub slip: Option<ArmourFall>,
    pub reason: &'static str,
}

pub fn fall_over(m: &mut Match, fall: FallOverArgs) -> Flow {
    let FallOverArgs {
        player,
        square,
        carried,
        slip,
        reason,
    } = fall;
    m.emit(Event::PlayerKnockedDown(PlayerKnockedDown {
        player,
        spill: Some(true),
    }))?;
    m.emit_status(player)?;
    let lying = ball_at(m, square);
    let ball = carried.or(lying);
    let mut after: Vec<Task> = vec![Box::new(move |m| {
        armour(
            m,
            Armour {
                fall: slip,
                ..Armour::of(player)
            },
        )
    })];
    if let Some(ball) = ball {
        m.place_ball(ball, square)?;
        let drop = drop_from(&m.format, square, ball);
        after.push(Box::new(move |m| bounce(m, drop)));
    }
    if let Some(other) = lying.filter(|_| lying != ball) {
        let aside = Bounce {
            ball: Some(other),
            bounces: Some(1),
            ..Bounce::at(square)
        };
        after.push(Box::new(move |m| bounce(m, aside)));
    }
    hold(m, |m| m.add_next(move |m| in_order(m, after)))?;
    m.trigger_turnover(reason)
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct DiveIntoVacatedArgs {
    pub diver: Option<PlayerId>,
    pub mover: PlayerId,
    pub vacated: Square,
    pub landing: Square,
}

pub fn dive_into_vacated(m: &mut Match, dive: DiveIntoVacatedArgs) -> Flow {
    let DiveIntoVacatedArgs {
        diver,
        mover,
        vacated,
        landing,
    } = dive;
    let Some(diver) = diver else {
        return Ok(());
    };
    let Some(from) = m.player(diver)?.at else {
        return Ok(());
    };
    m.player_mut(mover)?.at = Some(landing);
    let diving = m.player_mut(diver)?;
    diving.at = Some(vacated);
    diving.status = Status::Prone;
    m.emit(Event::PlayerMoved(PlayerMoved::along(
        diver,
        (from, vacated),
        vec![from, vacated],
    )))?;
    m.emit_status(diver)
}

pub fn drop_through_trapdoor(m: &mut Match, player: PlayerId, carried: Option<BallId>) -> Flow {
    let Some(exit_square) = m.player(player)?.at else {
        return Ok(());
    };
    if let Some(ball) = carried {
        m.place_ball(ball, exit_square)?;
    }
    m.player_mut(player)?.at = None;
    let trapdoor = Some(Trapdoor {
        carried_ball: carried.is_some(),
    });
    let fall = CrowdFall {
        trapdoor,
        ..CrowdFall::default()
    };
    hold(m, |m| {
        m.work.is_from_rest = true;
        let op = CrowdInjury {
            player,
            exit_square,
            fall,
        };
        let begun = fall_while_walking(m, op, Some("Fell through a Trapdoor"));
        m.work.is_from_rest = false;
        begun
    })
}
