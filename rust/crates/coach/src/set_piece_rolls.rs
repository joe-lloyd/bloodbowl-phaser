use domain::{
    inducements::match_inducements::holds_measure,
    rules::roll_preview::{CatchTargetArgs, catch_target},
    skills::contexts::CatchOrigin,
    state::{inducements::Measure, player::Player},
};

use crate::board::Board;

pub const SET_PIECE_ROLL: i32 = 2;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum PassCard {
    None,
    SetPiece,
}

#[must_use]
pub fn set_piece_cards(board: &Board) -> &'static [PassCard] {
    if holds_measure(board.game, board.us, Measure::SetPiece) {
        &[PassCard::None, PassCard::SetPiece]
    } else {
        &[PassCard::None]
    }
}

#[must_use]
pub fn catch_roll_for(board: &Board, mate: &Player, card: PassCard) -> i32 {
    match card {
        PassCard::SetPiece => SET_PIECE_ROLL,
        PassCard::None => {
            let args = CatchTargetArgs {
                player: mate,
                opponents: board.theirs(),
                origin: CatchOrigin::Pass,
            };
            catch_target(board.game, &args)
        }
    }
}
