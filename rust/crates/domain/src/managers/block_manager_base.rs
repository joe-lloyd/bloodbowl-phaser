use alloc::boxed::Box;

use crate::{
    events::{Event, SkillTriggered},
    game::{Flow, Match, Task},
    ids::PlayerId,
    operations::{
        bounce_operation::{ball_placed, bounce, drop_from},
        knock_down::fall_prone,
    },
    rules::{
        balls::{ball_on_square, resting_ball},
        pitch_squares::is_standable_square,
    },
    skill::Skill,
    square::Square,
    state::words::Action,
};

const NEIGHBOURS: [(i8, i8); 8] = [
    (0, -1),
    (1, -1),
    (1, 0),
    (1, 1),
    (0, 1),
    (-1, 1),
    (-1, 0),
    (-1, -1),
];

fn is_active_with(m: &Match, player: PlayerId, action: Action) -> bool {
    m.active
        .as_ref()
        .is_some_and(|active| active.player == player && active.action == Some(action))
}

#[must_use]
pub(crate) fn is_blitz_block(m: &Match, attacker: PlayerId) -> bool {
    is_active_with(m, attacker, Action::Blitz)
}

#[must_use]
pub(crate) fn is_ball_and_chain(m: &Match, attacker: PlayerId) -> bool {
    is_active_with(m, attacker, Action::BallAndChain)
}

#[must_use]
pub(crate) fn is_on_ball(m: &Match, player: PlayerId) -> bool {
    m.find(player)
        .is_some_and(|player| ball_on_square(m, player.at))
}

pub(crate) fn is_multiple_blocker(m: &Match, attacker: PlayerId) -> bool {
    m.blocks
        .multiple_block
        .as_ref()
        .is_some_and(|state| state.attacker == attacker)
}

fn adjacent_empty_square(m: &Match, from: Square) -> Option<Square> {
    NEIGHBOURS
        .into_iter()
        .map(|(x, y)| from.plus(Square { x, y }))
        .find(|&square| {
            is_standable_square(&m.format, square)
                && !ball_on_square(m, square)
                && m.player_at(square).is_none()
        })
}

pub(crate) fn drop_carrier_ball(m: &mut Match, player: PlayerId) -> Flow<Option<Task>> {
    let carrier = m.player(player)?;
    let Some(from) = carrier.at else {
        return Ok(None);
    };
    let ball = resting_ball(m, from);
    let spot = if carrier.has(Skill::SafePairOfHands) {
        adjacent_empty_square(m, from)
    } else {
        None
    };
    let Some(spot) = spot else {
        let drop = drop_from(&m.format, from, ball);
        return Ok(Some(Box::new(move |m| bounce(m, drop))));
    };
    m.place_ball(ball, spot)?;
    m.emit(ball_placed(spot))?;
    let effect = "Safe Pair of Hands: places the ball in an adjacent square";
    m.emit(Event::SkillTriggered(SkillTriggered::of(
        player,
        Skill::SafePairOfHands,
        effect,
    )))?;
    Ok(None)
}

pub(crate) fn knock_down_target(m: &mut Match, defender: PlayerId) -> Flow {
    fall_prone(m, defender)?;
    if m.active_team == Some(m.player(defender)?.team) {
        return m.trigger_turnover("Team-mate Knocked Down");
    }
    Ok(())
}
