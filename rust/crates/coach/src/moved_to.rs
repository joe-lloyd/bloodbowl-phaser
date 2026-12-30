use domain::square::Square;

use crate::{
    board::{Board, FieldPlayer},
    board_memo::Family,
    cells::{Key, key},
};

struct Copies;

impl Family for Copies {
    type Key = (u32, Key);
    type Value = FieldPlayer;
}

#[must_use]
pub fn moved_to(board: &Board, player: &FieldPlayer, at: Square) -> FieldPlayer {
    board
        .memo
        .get_or::<Copies>((board.serial_of(player), key(at)), || player.moved(at))
}
