use alloc::vec::Vec;

use crate::{
    game::Match,
    ids::{PlayerId, TeamId},
    square::Square,
    state::player::Player,
    variants::Format,
};

const SEWAGE_REACH: i32 = 2;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct PitchMove {
    pub player: PlayerId,
    pub to: Square,
}

#[must_use]
pub(crate) fn own_end_zone_step(team: TeamId) -> Square {
    Square::new(if team == TeamId::FIRST { -1 } else { 1 }, 0)
}

fn occupant_of(m: &Match, players: &[PlayerId], square: Square) -> Option<PlayerId> {
    players.iter().copied().find(|&player| {
        m.find(player)
            .is_some_and(|player| player.at == Some(square))
    })
}

#[derive(Clone, Copy, Debug)]
pub(crate) struct ShoveChainArgs<'a> {
    pub(crate) players: &'a [PlayerId],
    pub(crate) start: Square,
    pub(crate) back: Square,
}

pub(crate) fn shove_chain(m: &Match, args: ShoveChainArgs) -> Option<Vec<PitchMove>> {
    let ShoveChainArgs {
        players,
        start,
        back,
    } = args;
    let layout = m.format.layout;
    let mut moves = Vec::new();
    let mut square = layout.is_playable(start).then_some(start)?;
    while let Some(player) = occupant_of(m, players, square) {
        square = Some(square.plus(back)).filter(|&next| layout.is_playable(next))?;
        moves.push(PitchMove { player, to: square });
    }
    moves.reverse();
    Some(moves)
}

pub(crate) fn line_of_scrimmage_players(m: &Match, players: &[PlayerId]) -> Vec<PlayerId> {
    let is_on_line = |player: &&Player| {
        let frame = m.format.layout.frames.get(player.team.place());
        player
            .at
            .is_some_and(|at| frame.is_some_and(|frame| frame.on_scrimmage(at)))
    };
    players
        .iter()
        .filter_map(|&player| m.find(player))
        .filter(is_on_line)
        .map(|player| player.id)
        .collect()
}

#[must_use]
pub(crate) fn within_two_of_obstacle(format: &Format, square: Square) -> bool {
    let layout = format.layout;
    layout
        .squares()
        .any(|other| layout.obstacle_at(other).is_some() && other.distance(square) <= SEWAGE_REACH)
}

#[must_use]
pub fn next_to_wall(format: &Format, square: Square) -> bool {
    let layout = format.layout;
    layout.has_walled_sidelines && (square.y == 0 || square.y == layout.rows.saturating_sub(1))
}
