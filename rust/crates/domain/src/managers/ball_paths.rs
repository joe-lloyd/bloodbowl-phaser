use alloc::vec::Vec;

use crate::{
    ids::TeamId,
    rules::pitch_squares::free_neighbours,
    skill::Skill,
    square::Square,
    state::{player::Player, words::Status},
    variants::Format,
};

const ON_THE_BALL_SQUARES: usize = 3;

#[must_use]
pub const fn throw_in_directions(format: &Format, from: Square) -> [Square; 3] {
    if from.x <= 0 {
        return [Square::new(1, -1), Square::new(1, 0), Square::new(1, 1)];
    }
    if from.x >= format.layout.cols.saturating_sub(1) {
        return [Square::new(-1, -1), Square::new(-1, 0), Square::new(-1, 1)];
    }
    if from.y <= 0 {
        return [Square::new(-1, 1), Square::new(0, 1), Square::new(1, 1)];
    }
    [Square::new(-1, -1), Square::new(0, -1), Square::new(1, -1)]
}

fn is_marked_at(square: Square, opponents: &[&Player]) -> bool {
    opponents.iter().any(|opponent| {
        opponent.is(Status::Active) && opponent.at.is_some_and(|at| at.is_beside(square))
    })
}

#[must_use]
pub fn kickoff_on_the_ball_reactor<'a>(
    receiving: &[&'a Player],
    opponents: &[&Player],
) -> Option<&'a Player> {
    let may_react = |player: &&'a Player| {
        player.is(Status::Active)
            && player.has(Skill::OnTheBall)
            && player.at.is_some_and(|at| !is_marked_at(at, opponents))
    };
    receiving
        .iter()
        .copied()
        .filter(may_react)
        .min_by_key(|player| player.at.map(|at| (at.y, at.x)))
}

#[derive(Clone, Copy)]
pub struct KickoffRun<'a> {
    pub players: &'a [&'a Player],
    pub opponents: &'a [&'a Player],
    pub kicking: TeamId,
    pub ball: Square,
}

fn kickoff_on_the_ball_step(
    format: &Format,
    current: Square,
    run: (&KickoffRun, &[Square]),
) -> Option<Square> {
    let (
        KickoffRun {
            opponents,
            kicking,
            ball,
            ..
        },
        occupied,
    ) = run;
    let half = format.layout.cols / 2;
    let is_own_half = |square: &Square| (square.x >= half) == (*kicking == TeamId::FIRST);
    free_neighbours(format, current, |square| occupied.contains(&square))
        .into_iter()
        .filter(|square| is_own_half(square) && !is_marked_at(*square, opponents))
        .min_by_key(|square| (square.distance(*ball), square.y, square.x))
}

#[must_use]
pub fn kickoff_on_the_ball_path(
    format: &Format,
    reactor: &Player,
    run: &KickoffRun,
) -> Vec<Square> {
    let others = run.players.iter().filter(|player| player.id != reactor.id);
    let occupied: Vec<Square> = others.filter_map(|player| player.at).collect();
    let next = |at: &Square| kickoff_on_the_ball_step(format, *at, (run, &occupied));
    let first = reactor.at.as_ref().and_then(next);
    core::iter::successors(first, next)
        .take(ON_THE_BALL_SQUARES)
        .collect()
}
