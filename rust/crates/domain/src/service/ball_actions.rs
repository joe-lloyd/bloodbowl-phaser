use alloc::{boxed::Box, format, string::String, vec::Vec};

use crate::{
    commands,
    controllers::pass_controller::{MeasureRangeArgs, PassType, measure_range, range_value},
    game::{Flow, Match, Task, fault},
    ids::PlayerId,
    kickoff::ball_conditions::carrier_may_pass,
    operations::{
        bounce_operation::ball_placed,
        handoff_operation::{Handoff, handoff},
        pass_operation::{Pass, pass},
        punt_operation::{Punt, punt},
    },
    rules::{
        balls::{ball_on_square, place_ball, resting_ball},
        bloodlust::hungry_with_no_thrall,
        handoff::is_legal_handoff_target,
        pass_path::path_crosses_off_pitch,
        pitch_squares::{is_standable_square, is_wall_square},
        turn_spend::{BallMovedArgs, Counted, ball_moved, move_ball},
        weather::weather_effects,
    },
    service::activation::{bite_before_ball_action, cannot_act_now, take_unsated_bloodlust},
    skill::Skill,
    square::Square,
    state::{
        player::Player,
        turn::BallId,
        words::{Action, Phase},
    },
};

pub fn place_and_show_ball(m: &mut Match, ball: BallId, at: Square) -> Flow {
    place_ball(m, ball, Some(at))?;
    m.emit(ball_placed(at))
}

pub fn throw_ball(m: &mut Match, command: &commands::Pass) -> Flow {
    let passer = command.player;
    let target = Square::of(command.x, command.y);
    let hail_mary = command.hail_mary == Some(true);
    let (from, ball) = transfer_carrier(m, passer, Counted::Pass)?;
    if let Some(refusal) = pass_target_refusal(
        m,
        m.player(passer)?,
        PassAttempt {
            from,
            target,
            hail_mary,
        },
    ) {
        return fault(refusal);
    }
    let start: Task = Box::new(move |m| {
        pass(
            m,
            Pass {
                passer,
                target,
                hail_mary,
            },
        )
    });
    start_transfer(
        m,
        Transfer {
            passer,
            kind: Counted::Pass,
            ball,
        },
        start,
    )
}

#[derive(Clone, Copy)]
struct PassAttempt {
    from: Square,
    target: Square,
    hail_mary: bool,
}

fn pass_path_refusal(m: &Match, passer: &Player, attempt: PassAttempt) -> Option<&'static str> {
    if path_crosses_off_pitch(&m.format, attempt.from, attempt.target) {
        return Some("The pass would cross a corner of the pitch");
    }
    let is_at_rival = m
        .player_at(attempt.target)
        .is_some_and(|occupant| occupant.team != passer.team);
    (is_at_rival && !m.format.rules.format.may_passes_target_rivals)
        .then_some("A pass cannot target an opposing player")
}

fn pass_target_refusal(m: &Match, passer: &Player, attempt: PassAttempt) -> Option<String> {
    let PassAttempt {
        from,
        target,
        hail_mary,
    } = attempt;
    if hail_mary && !passer.has(Skill::HailMaryPass) {
        return Some("Player does not have Hail Mary Pass".into());
    }
    if !carrier_may_pass(m) {
        return Some("Sticky Sludge: the ball carrier cannot Pass this drive".into());
    }
    if !is_standable_square(&m.format, target) && !is_wall_square(&m.format, target) {
        return Some("Target is off the pitch".into());
    }
    if let Some(refusal) = pass_path_refusal(m, passer, attempt) {
        return Some(refusal.into());
    }
    if !hail_mary && range_value(from, target).is_none() {
        return Some("Target is beyond the Range Ruler".into());
    }
    weather_refusal(
        m,
        measure_range(
            &m.format,
            MeasureRangeArgs {
                from,
                to: target,
                hail_mary,
            },
        )
        .kind,
    )
}

fn weather_refusal(m: &Match, pass_type: PassType) -> Option<String> {
    let allowed = weather_effects(m.weather).pass_types;
    if allowed.contains(&pass_type) {
        return None;
    }
    let only = if allowed.len() == 1 {
        "a Quick Pass"
    } else {
        "a Quick or Short Pass"
    };
    Some(format!("{}: only {only} may be attempted", m.weather))
}

pub fn hand_off_ball(m: &mut Match, passer: PlayerId, target: PlayerId) -> Flow {
    let (_, ball) = transfer_carrier(m, passer, Counted::Handoff)?;
    let (hander, mate) = (m.player(passer)?, m.player(target)?);
    if mate.at.is_none() {
        return fault("Target not found");
    }
    if !is_legal_handoff_target(hander, mate) {
        return fault("Illegal hand-off target");
    }
    let start: Task = Box::new(move |m| handoff(m, Handoff { passer, target }));
    start_transfer(
        m,
        Transfer {
            passer,
            kind: Counted::Handoff,
            ball,
        },
        start,
    )
}

fn may_punt(m: &Match, player: PlayerId) -> bool {
    let is_declared = m
        .active
        .as_ref()
        .is_some_and(|active| active.player == player && active.action == Some(Action::Punt));
    let has_punt = |punter: &Player| punter.has(Skill::Punt) && ball_on_square(m, punter.at);
    !cannot_act_now(m, player)
        && !m.turn.has_punted
        && is_declared
        && m.find(player).is_some_and(has_punt)
}

pub fn punt_ball(m: &mut Match, player: PlayerId, facing: Square) -> Flow {
    if !may_punt(m, player) {
        return Ok(());
    }
    m.turn.has_punted = true;
    m.add(move |m| punt(m, Punt { player, facing }))
}

fn transfer_carrier(m: &Match, player: PlayerId, kind: Counted) -> Flow<(Square, BallId)> {
    if cannot_act_now(m, player) {
        return fault("player-cannot-act-now");
    }
    if m.phase != Phase::Play {
        return fault("Not in play phase");
    }
    let carrier = m.player(player)?;
    let Some(at) = carrier.at else {
        return fault("Player not found");
    };
    if !ball_on_square(m, at) {
        return fault("Player does not have ball");
    }
    let ball = resting_ball(m, at);
    if ball_moved(
        &m.format,
        BallMovedArgs {
            ledger: &m.turn.spend,
            kind,
            ball,
        },
    ) {
        return fault("This ball was already passed or handed off this turn");
    }
    let teammates: Vec<&Player> = m.teammates_of(player).collect();
    if hungry_with_no_thrall(m, carrier, &teammates) {
        return fault(format!(
            "{} must bite an adjacent Thrall Lineman first",
            carrier.name()
        ));
    }
    Ok((at, ball))
}

#[derive(Clone, Copy)]
struct Transfer {
    passer: PlayerId,
    kind: Counted,
    ball: BallId,
}

fn start_transfer(m: &mut Match, transfer: Transfer, operation: Task) -> Flow {
    let Transfer { passer, kind, ball } = transfer;
    if !take_unsated_bloodlust(m, passer)? {
        m.turn.spend = move_ball(&m.turn.spend, kind, ball);
        return m.add(operation);
    }
    bite_before_ball_action(
        m,
        passer,
        Box::new(move |m| {
            m.turn.spend = move_ball(&m.turn.spend, kind, ball);
            m.add_next(operation)
        }),
    )
}
