use crate::{
    game::{Flow, Match, fault},
    rules::square_set::SquareSet,
    square::Square,
    state::{
        player::Player,
        turn::{BallId, BallSlot},
        words::Phase,
    },
};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct GroundBall {
    pub id: BallId,
    pub at: Square,
    pub is_stray: bool,
}

const FIRST_BALL: BallId = 0;

pub fn clear_balls(m: &mut Match, count: usize) -> Flow {
    m.balls.clear();
    m.balls.resize(count.clamp(1, 2), BallSlot::default());
    Ok(())
}

fn is_ball_in_the_air(m: &Match) -> bool {
    m.phase == Phase::Kickoff && m.kick.is_some() && m.ball_square(FIRST_BALL).is_some()
}

pub fn ground_balls(m: &Match) -> impl Iterator<Item = GroundBall> {
    let is_airborne = is_ball_in_the_air(m);
    (0..)
        .zip(&m.balls)
        .filter(move |(id, _)| !(is_airborne && *id == FIRST_BALL))
        .filter_map(|(id, slot)| {
            slot.at.map(|at| GroundBall {
                id,
                at,
                is_stray: slot.is_stray,
            })
        })
}

#[must_use]
pub fn ball_in_reach(m: &Match, here: Square, reachable: &SquareSet) -> Option<Square> {
    let mut lying = ground_balls(m).map(|ball| ball.at);
    let is_held = lying.any(|at| at == here);
    if is_held {
        return Some(here);
    }
    ground_balls(m)
        .map(|ball| ball.at)
        .find(|at| reachable.has(*at))
}

#[must_use]
pub fn ground_ball(m: &Match) -> Option<Square> {
    if is_ball_in_the_air(m) {
        None
    } else {
        m.ball_square(FIRST_BALL)
    }
}

#[must_use]
pub fn ball_at(m: &Match, square: impl Into<Option<Square>>) -> Option<BallId> {
    let square = square.into()?;
    let here = || ground_balls(m).filter(|ball| ball.at == square);
    here()
        .find(|ball| !ball.is_stray)
        .or_else(|| here().next())
        .map(|ball| ball.id)
}

#[must_use]
pub fn ball_on_square(m: &Match, square: impl Into<Option<Square>>) -> bool {
    ball_at(m, square).is_some()
}

#[must_use]
pub fn ball_of(m: &Match, player: &Player) -> Option<BallId> {
    ball_at(m, player.at)
}

#[must_use]
pub fn may_take_ball(m: &Match, player: &Player, ball: BallId) -> bool {
    let does_hold_other = player.at.is_some() && other_ball_square(m, ball) == player.at;
    let active = m.active_as(player.id);
    let dropped = active.and_then(|active| active.dropped_ball);
    !does_hold_other && dropped.is_none_or(|dropped| dropped == ball)
}

#[must_use]
pub fn resting_ball(m: &Match, square: impl Into<Option<Square>>) -> BallId {
    let Some(square) = square.into() else {
        return FIRST_BALL;
    };
    (0..)
        .zip(&m.balls)
        .find(|(_, slot)| slot.at == Some(square))
        .map_or(FIRST_BALL, |(id, _)| id)
}

#[must_use]
pub fn ball_square(m: &Match, ball: BallId) -> Option<Square> {
    m.ball_square(ball)
}

fn slot_of(m: &mut Match, ball: BallId) -> Flow<&mut BallSlot> {
    m.balls
        .get_mut(usize::from(ball))
        .map_or_else(|| fault("This match has one ball"), Ok)
}

#[must_use]
pub fn is_stray(m: &Match, ball: BallId) -> bool {
    m.balls
        .get(usize::from(ball))
        .is_some_and(|slot| slot.is_stray)
}

pub fn mark_stray(m: &mut Match, ball: BallId) -> Flow {
    if m.ball_square(ball).is_some() {
        slot_of(m, ball)?.is_stray = true;
    }
    Ok(())
}

pub fn place_ball(m: &mut Match, ball: BallId, at: Option<Square>) -> Flow {
    *slot_of(m, ball)? = BallSlot {
        at,
        is_stray: false,
    };
    Ok(())
}

#[must_use]
pub fn other_ball_square(m: &Match, ball: BallId) -> Option<Square> {
    m.ball_square(BallId::from(ball == FIRST_BALL))
}
