use alloc::vec::Vec;

use crate::{
    game::Match,
    rules::{balls::ball_on_square, pitch_squares::is_standable_square},
    skill::Skill,
    square::Square,
    state::{player::Player, words::Action},
};

#[must_use]
pub fn may_leave_ball(m: &Match, player: &Player) -> bool {
    let active = m.active_as(player.id);
    active.is_some_and(|active| active.action == Some(Action::Move))
        && player.has(Skill::Fumblerooski)
        && ball_on_square(m, player.at)
}

#[must_use]
pub fn ball_drop_squares(
    m: &Match,
    from: Square,
    is_occupied: impl Fn(Square) -> bool,
) -> Vec<Square> {
    from.around()
        .filter(|&square| {
            is_standable_square(&m.format, square)
                && !is_occupied(square)
                && !ball_on_square(m, square)
        })
        .collect()
}
