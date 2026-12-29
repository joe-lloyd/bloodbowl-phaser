use crate::{square::Square, state::player::Player};

fn does_mark(player: &Player, square: Square) -> bool {
    player.at.is_some_and(|at| at.is_beside(square)) && player.has_tackle_zone()
}

pub fn marking_players<'a>(square: Square, opponents: &'a [&'a Player]) -> impl Iterator<Item = &'a Player> {
    opponents.iter().copied().filter(move |player| does_mark(player, square))
}

#[must_use]
pub fn count_marking(square: impl Into<Option<Square>>, opponents: &[&Player]) -> i32 {
    let Some(square) = square.into() else {
        return 0;
    };
    opponents.iter().map(|player| i32::from(does_mark(player, square))).sum()
}
