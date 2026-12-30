use crate::{
    game::Match,
    ids::PlayerId,
    square::Square,
    state::{
        player::Player,
        words::{Action, KeyWord},
    },
};

const RIVAL_REACH: i32 = 2;

#[must_use]
pub fn can_secure_ball(player: &Player, ball: Option<Square>, others: &[&Player]) -> bool {
    let Some(ball) = ball else {
        return false;
    };
    if player.has_keyword(KeyWord::BigGuy) || player.at == Some(ball) {
        return false;
    }
    let is_in_the_way = |other: &&Player| {
        other.at.is_some_and(|at| {
            at == ball
                || (other.team != player.team
                    && at.distance(ball) <= RIVAL_REACH
                    && other.has_tackle_zone())
        })
    };
    !others.iter().any(is_in_the_way)
}

#[must_use]
pub fn is_securing_ball(m: &Match, player: PlayerId) -> bool {
    let active = m.active_as(player);
    active.is_some_and(|active| active.action == Some(Action::SecureBall))
}
