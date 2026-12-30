use core::borrow::Borrow;

use crate::{square::Square, state::player::Player};

fn does_mark(player: &Player, square: Square) -> bool {
    player.at.is_some_and(|at| at.is_beside(square)) && player.has_tackle_zone()
}

pub fn marking_players<P: Borrow<Player>>(
    square: Square,
    opponents: &[P],
) -> impl Iterator<Item = &Player> {
    opponents
        .iter()
        .map(Borrow::borrow)
        .filter(move |player| does_mark(player, square))
}

#[must_use]
pub fn count_marking<P: Borrow<Player>>(square: impl Into<Option<Square>>, opponents: &[P]) -> i32 {
    let Some(square) = square.into() else {
        return 0;
    };
    opponents
        .iter()
        .map(|player| i32::from(does_mark(player.borrow(), square)))
        .sum()
}
