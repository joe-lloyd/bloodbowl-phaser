use alloc::vec::Vec;

use crate::{
    events::PushTier,
    rules::pitch_squares::is_open_push_square,
    square::Square,
    state::{
        blocks::PushChain,
        words::{AfterPush, BlockFace},
    },
    variants::Format,
};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum FollowUpStep {
    Asked,
    Forced,
    None,
}

#[must_use]
pub const fn is_pow(result: BlockFace) -> bool {
    matches!(result, BlockFace::Pow | BlockFace::PowDodge)
}

#[must_use]
pub const fn allows_follow_up(result: BlockFace) -> bool {
    is_pow(result) || matches!(result, BlockFace::Push)
}

#[must_use]
pub const fn after_push(chain: &PushChain) -> AfterPush {
    if !chain.links.is_empty() {
        AfterPush::Standing
    } else if chain.knock_down_defender {
        AfterPush::Down
    } else if chain.frenzy {
        AfterPush::Frenzy
    } else {
        AfterPush::Standing
    }
}

#[must_use]
pub const fn follow_up_step(chain: &PushChain) -> FollowUpStep {
    if chain.prevent_follow_up {
        FollowUpStep::None
    } else if chain.force_follow_up {
        FollowUpStep::Forced
    } else {
        FollowUpStep::Asked
    }
}

fn push_candidates(from: Square, pushed: Square) -> [Square; 3] {
    let Square { x, y } = pushed.minus(from).direction();
    let steps = if x != 0 && y != 0 {
        [(x, y), (x, 0), (0, y)]
    } else if x != 0 {
        [(x, 0), (x, 1), (x, -1)]
    } else {
        [(0, y), (1, y), (-1, y)]
    };
    steps.map(|(x, y)| pushed.plus(Square { x, y }))
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct PushOptions {
    pub options: Vec<Square>,
    pub tier: PushTier,
}

#[derive(Clone, Copy)]
pub struct PushSquares<'a> {
    pub format: &'a Format,
    pub pushed: Square,
    pub is_occupied: &'a dyn Fn(Square) -> bool,
}

#[must_use]
pub fn get_push_options(squares: PushSquares, from: Square) -> PushOptions {
    let PushSquares {
        format,
        pushed,
        is_occupied,
    } = squares;
    let candidates = push_candidates(from, pushed);
    let (open, edges): (Vec<Square>, Vec<Square>) = candidates
        .into_iter()
        .partition(|&square| is_open_push_square(format, pushed, square));
    let (taken, free): (Vec<Square>, Vec<Square>) =
        open.into_iter().partition(|&square| is_occupied(square));
    if !free.is_empty() {
        PushOptions {
            options: free,
            tier: PushTier::Open,
        }
    } else if !edges.is_empty() {
        PushOptions {
            options: edges,
            tier: PushTier::Crowd,
        }
    } else {
        PushOptions {
            options: taken,
            tier: PushTier::Chain,
        }
    }
}

#[must_use]
pub fn get_grab_push_options(squares: PushSquares) -> Vec<Square> {
    let PushSquares {
        format,
        pushed,
        is_occupied,
    } = squares;
    pushed
        .around()
        .filter(|&square| is_open_push_square(format, pushed, square) && !is_occupied(square))
        .collect()
}

#[must_use]
pub fn side_step_changes_push(squares: PushSquares, from: Square) -> bool {
    match get_grab_push_options(squares).len() {
        0 => false,
        1 => get_push_options(squares, from).tier != PushTier::Open,
        _ => true,
    }
}
