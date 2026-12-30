use alloc::vec::Vec;

use crate::{
    rules::{
        pitch_squares::{is_standable_square, ring_around},
        square_set::SquareSet,
    },
    skill::Skill,
    square::Square,
    state::{player::Player, words::Status},
    variants::Format,
};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct JumpTarget {
    pub over: Square,
    pub dest: Square,
}

pub const JUMP_COST: i32 = 2;

#[must_use]
pub fn push_back_squares(from: Square, over: Square) -> [Square; 3] {
    let Square { x, y } = over.minus(from).direction();
    let beyond = |x, y| over.plus(Square { x, y });
    match (x, y) {
        (0, _) => [beyond(0, y), beyond(-1, y), beyond(1, y)],
        (_, 0) => [beyond(x, 0), beyond(x, -1), beyond(x, 1)],
        _ => [beyond(x, y), beyond(x, 0), beyond(0, y)],
    }
}

#[derive(Clone, Copy)]
pub struct JumpTargetsArgs<'a> {
    pub from: Square,
    pub others: &'a [&'a Player],
    pub can_jump_anything: bool,
}

fn is_down(player: &Player) -> bool {
    player.is(Status::Prone) || player.is(Status::Stunned)
}

#[must_use]
pub fn jump_targets(
    args: JumpTargetsArgs,
    is_in_bounds: impl Fn(Square) -> bool,
) -> Vec<JumpTarget> {
    let JumpTargetsArgs {
        from,
        others,
        can_jump_anything,
    } = args;
    let occupied: SquareSet = others.iter().filter_map(|other| other.at).collect();
    let jumped = others
        .iter()
        .filter(|other| can_jump_anything || is_down(other))
        .filter_map(|other| other.at)
        .filter(|at| at.is_beside(from));
    let empty = ring_around(from, 1)
        .filter(|over| can_jump_anything && is_in_bounds(*over) && !occupied.has(*over));
    jumped
        .chain(empty)
        .flat_map(|over| push_back_squares(from, over).map(|dest| JumpTarget { over, dest }))
        .filter(|target| {
            target.dest != from && is_in_bounds(target.dest) && !occupied.has(target.dest)
        })
        .collect()
}

#[must_use]
pub fn may_jump_anything(player: &Player) -> bool {
    player.has(Skill::Leap) || player.has(Skill::Pogo)
}

#[derive(Clone, Copy)]
pub struct LegalJumpTargetsArgs<'a> {
    pub player: &'a Player,
    pub from: Square,
    pub players: &'a [&'a Player],
}

#[must_use]
pub fn legal_jump_targets(format: &Format, args: LegalJumpTargetsArgs) -> Vec<JumpTarget> {
    let LegalJumpTargetsArgs {
        player,
        from,
        players,
    } = args;
    let others: Vec<&Player> = players
        .iter()
        .copied()
        .filter(|other| other.id != player.id)
        .collect();
    let args = JumpTargetsArgs {
        from,
        others: &others,
        can_jump_anything: may_jump_anything(player),
    };
    jump_targets(args, |square| is_standable_square(format, square))
}

#[must_use]
pub fn jump_rushes(used: i32, ma: i32) -> i32 {
    (used + JUMP_COST - ma).clamp(0, JUMP_COST)
}
