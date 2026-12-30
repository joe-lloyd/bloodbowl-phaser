use alloc::{format, sync::Arc, vec, vec::Vec};

use super::movement_shared::{
        DiveIntoVacatedArgs, FallOverArgs, dive_into_vacated, drop_through_trapdoor, fall_over,
        finish_if_spent, held_in_square, hold, movement_used, park, roll_rush, run_first,
    };
use crate::{
    controllers::dodge_controller::calculate_dodge_modifiers,
    events::{Event, PlayerMoved},
    game::{Flow, Match, fault},
    ids::PlayerId,
    inducements::match_inducements::trapdoor_opens,
    kickoff::drive_effects::with_drive_modifiers,
    operations::{
        armour_operation::ArmourFall,
        bounce_operation::{Bounce, ball_placed, bounce},
        pickup_operation::{Pickup, pickup},
    },
    rolls::{Check, Checked},
    rules::{
        balls::{ball_at, may_take_ball},
        jump::{JUMP_COST, LegalJumpTargetsArgs, jump_rushes, legal_jump_targets},
        secure_ball::is_securing_ball,
        steady_footing::steady_footing_saves,
    },
    skills::{
        contexts::{DodgeResolvedContext, JumpDeclaredContext},
        folds::{adjacent_standing_of, fold_jump_declared, fold_jump_resolved},
        movement::move_allowance,
        rerolls::{WithRerollOfferArgs, with_reroll_offer},
    },
    square::Square,
    state::{
        player::Player,
        questions::RollKind,
        turn::BallId,
        words::{Phase, Stat, Status},
    },
};

struct JumpRun {
    player: PlayerId,
    ma: i32,
    allowance: i32,
    from: Square,
    target: Square,
    over: Square,
    opponents: Vec<PlayerId>,
    pre_used: i32,
    ball: Option<BallId>,
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum Landed {
    OnBall,
    Done,
}

pub fn jump_player(m: &mut Match, player: PlayerId, target: Square) -> Flow {
    park(m, |m| {
        let jump = prepare_jump(m, player, target)?;
        if !rush_for_jump(m, &jump)? {
            return fall_on_rush(m, &jump);
        }
        let left_markers = adjacent_standing_of(m, jump.from, &jump.opponents);
        match declare_jump(m, &jump, &left_markers)? {
            Some(modifier) => leap(
                m,
                &jump,
                Leap {
                    left_markers,
                    modifier,
                },
            ),
            None => m.finish_activation(player),
        }
    })
}

fn refuse<T>(m: &mut Match, notice: &str, reason: &str) -> Flow<T> {
    m.emit(Event::Notification(notice.into()))?;
    fault(reason)
}

fn jumped_square(m: &Match, player: &Player, target: Square) -> Option<Square> {
    let players: Vec<&Player> = m.everyone().collect();
    let args = LegalJumpTargetsArgs {
        player,
        from: player.at?,
        players: &players,
    };
    legal_jump_targets(&m.format, args)
        .iter()
        .find(|jump| jump.dest == target)
        .map(|jump| jump.over)
}

fn prepare_jump(m: &mut Match, player: PlayerId, target: Square) -> Flow<JumpRun> {
    let Some(from) = m.player(player)?.at else {
        return fault("Player not found!");
    };
    if held_in_square(m, player)? {
        return fault("Cannot move");
    }
    let jumper = m.player(player)?;
    if !jumper.is(Status::Active) {
        return fault("Only a Standing player may Jump");
    }
    let Some(over) = jumped_square(m, jumper, target) else {
        let notice = "You may only Jump over an adjacent player into their push-back squares";
        return refuse(m, notice, "Invalid Jump");
    };
    let view = with_drive_modifiers(m, jumper);
    let (ma, allowance, pre_used) = (
        view.stats.get(Stat::Ma),
        move_allowance(&view),
        movement_used(m, player),
    );
    if pre_used + JUMP_COST > allowance {
        let notice = format!("{} does not have the Movement to Jump", jumper.name());
        return refuse(m, &notice, "Not enough movement to Jump");
    }
    let opponents = m
        .opponents_of(jumper.team)
        .filter(|rival| rival.is(Status::Active) && rival.at.is_some())
        .map(|rival| rival.id)
        .collect();
    Ok(JumpRun {
        player,
        ma,
        allowance,
        from,
        target,
        over,
        opponents,
        pre_used,
        ball: ball_at(m, from),
    })
}

fn rush_for_jump(m: &mut Match, jump: &JumpRun) -> Flow<bool> {
    let needed = jump_rushes(jump.pre_used, jump.ma);
    let before = jump.pre_used + JUMP_COST - jump.ma - needed;
    for rush in 1..=needed {
        if !roll_rush(m, jump.player, before + rush)?.success
            && !steady_footing_saves(m, jump.player)?
        {
            return Ok(false);
        }
    }
    Ok(true)
}

fn fall_on_rush(m: &mut Match, jump: &JumpRun) -> Flow {
    m.player_mut(jump.player)?.status = Status::Prone;
    m.turn.movement_used.set(jump.player, jump.allowance);
    fall_over(
        m,
        FallOverArgs {
            player: jump.player,
            square: jump.from,
            carried: jump.ball,
            slip: Some(ArmourFall::Rush),
            reason: "Failed Rush",
        },
    )?;
    m.finish_activation(jump.player)
}

fn jump_declared_context(m: &Match, jump: &JumpRun) -> JumpDeclaredContext {
    let opponents: Vec<&Player> = jump
        .opponents
        .iter()
        .filter_map(|&rival| m.find(rival))
        .collect();
    let marks = |square| calculate_dodge_modifiers(square, &opponents);
    JumpDeclaredContext {
        player: jump.player,
        from: jump.from,
        to: jump.target,
        over: jump.over,
        negative_modifier: marks(jump.from).min(marks(jump.target)),
        bonus_modifier: 0,
        escape_cancelled: false,
        triggers: Vec::new(),
    }
}

fn declare_jump(m: &mut Match, jump: &JumpRun, left_markers: &[PlayerId]) -> Flow<Option<i32>> {
    let mut ctx = jump_declared_context(m, jump);
    fold_jump_declared(m, left_markers, &mut ctx)?;
    if !ctx.escape_cancelled {
        fold_jump_declared(m, &[jump.player], &mut ctx)?;
    }
    m.announce(ctx.triggers)?;
    Ok((!ctx.escape_cancelled).then_some(ctx.negative_modifier + ctx.bonus_modifier))
}

struct Leap {
    left_markers: Vec<PlayerId>,
    modifier: i32,
}

fn roll_jump(m: &mut Match, player: PlayerId, modifier: i32) -> Flow<(Checked, i32)> {
    let jumper = m.player(player)?;
    let (card, target) = (Arc::clone(&jumper.card), jumper.stats.get(Stat::Ag));
    let mut roll = |m: &mut Match| {
        m.roll_skill_check(Check {
            reason: "Jump",
            target,
            modifier,
            player: Some(&card.name),
            team: None,
        })
    };
    Ok((
        with_reroll_offer(
            m,
            WithRerollOfferArgs::of(player, RollKind::Jump, &mut roll),
        )?,
        target,
    ))
}

fn leap(m: &mut Match, jump: &JumpRun, leap: Leap) -> Flow {
    let (roll, is_up) = take_off(m, jump, leap)?;
    if !is_up && !steady_footing_saves(m, jump.player)? {
        return fall_from_jump(m, jump, roll);
    }
    let destination = if is_up || roll != 1 {
        jump.target
    } else {
        jump.from
    };
    match land_jump(m, jump, destination)? {
        Landed::OnBall => reach_for_ball(m, jump.player),
        Landed::Done => Ok(()),
    }
}

fn take_off(m: &mut Match, jump: &JumpRun, leap: Leap) -> Flow<(i32, bool)> {
    let Leap {
        left_markers,
        modifier,
    } = leap;
    let (player, vacated, landing) = (jump.player, jump.from, jump.target);
    let (rolled, target) = roll_jump(m, player, modifier)?;
    m.turn.movement_used.set(player, jump.pre_used + JUMP_COST);
    let mut resolved = DodgeResolvedContext {
        player,
        from: vacated,
        to: landing,
        natural_roll: rolled.roll,
        target,
        modifiers: modifier,
        success: rolled.success,
        prone_in_vacated: None,
        follow_into: None,
        triggers: Vec::new(),
    };
    fold_jump_resolved(m, &left_markers, &mut resolved)?;
    m.announce(core::mem::take(&mut resolved.triggers))?;
    let diver = resolved.prone_in_vacated;
    dive_into_vacated(
        m,
        DiveIntoVacatedArgs {
            diver,
            mover: player,
            vacated,
            landing,
        },
    )?;
    Ok((rolled.roll, resolved.success))
}

fn reach_for_ball(m: &mut Match, player: PlayerId) -> Flow {
    if hold(m, |m| pickup(m, Pickup { player }))? {
        finish_after_pickup(m, player)?;
        if m.phase != Phase::Touchdown {
            return Ok(());
        }
    }
    run_first(m)
}

fn flight(jump: &JumpRun, to: Square) -> PlayerMoved {
    let path = vec![jump.from, to];
    PlayerMoved {
        ball_from: jump.ball.map(|_| jump.from),
        ball_path: jump.ball.map(|_| path.clone()),
        jumped: Some(to == jump.target),
        ..PlayerMoved::along(jump.player, (jump.from, to), path)
    }
}

fn land_jump(m: &mut Match, jump: &JumpRun, destination: Square) -> Flow<Landed> {
    m.player_mut(jump.player)?.at = Some(destination);
    m.emit(Event::PlayerMoved(flight(jump, destination)))?;
    if destination == jump.target && trapdoor_opens(m, jump.player, destination)? {
        drop_through_trapdoor(m, jump.player, jump.ball)?;
        return Ok(Landed::Done);
    }
    match jump.ball {
        Some(ball) if does_score_end_jump(m, jump.player, Carried { ball, destination })? => {
            return Ok(Landed::Done);
        }
        None if may_pick_up(m, jump.player, destination)? => return Ok(Landed::OnBall),
        Some(_) | None => {}
    }
    finish_if_spent(m, jump.player)?;
    Ok(Landed::Done)
}

fn may_pick_up(m: &mut Match, player: PlayerId, destination: Square) -> Flow<bool> {
    let Some(lying) = ball_at(m, destination) else {
        return Ok(false);
    };
    if may_take_ball(m, m.player(player)?, lying) {
        return Ok(true);
    }
    knock_aside(m, destination, lying)?;
    Ok(false)
}

fn knock_aside(m: &mut Match, square: Square, ball: BallId) -> Flow {
    let aside = Bounce {
        ball: Some(ball),
        bounces: Some(1),
        ..Bounce::at(square)
    };
    hold(m, |m| m.add(move |m| bounce(m, aside)))
}

#[derive(Clone, Copy)]
struct Carried {
    ball: BallId,
    destination: Square,
}

fn does_score_end_jump(m: &mut Match, player: PlayerId, carried: Carried) -> Flow<bool> {
    let Carried { ball, destination } = carried;
    let lying = ball_at(m, destination);
    m.place_ball(ball, destination)?;
    m.emit(ball_placed(destination))?;
    if let Some(other) = lying.filter(|&lying| lying != ball) {
        knock_aside(m, destination, other)?;
    }
    if !m.frame(m.player(player)?.team)?.scores_at(destination) {
        return Ok(false);
    }
    hold(m, |m| m.add_touchdown(player))?;
    Ok(!m.format.rules.format.is_scored_in_points)
}

fn finish_after_pickup(m: &mut Match, player: PlayerId) -> Flow {
    if is_securing_ball(m, player) {
        m.finish_activation(player)
    } else {
        finish_if_spent(m, player)
    }
}

fn fall_from_jump(m: &mut Match, jump: &JumpRun, roll: i32) -> Flow {
    let square = if roll == 1 { jump.from } else { jump.target };
    let faller = m.player_mut(jump.player)?;
    faller.at = Some(square);
    faller.status = Status::Prone;
    if square != jump.from {
        m.emit(Event::PlayerMoved(flight(jump, square)))?;
    }
    fall_over(
        m,
        FallOverArgs {
            player: jump.player,
            square,
            carried: jump.ball,
            slip: None,
            reason: "Failed Jump",
        },
    )?;
    m.finish_activation(jump.player)
}
