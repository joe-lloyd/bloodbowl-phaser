use domain::{
    ids::TeamId, rules::pitch_squares::barricade_between, square::Square, state::player::Player,
    state::words::Stat,
};

use crate::{
    board::Board,
    cells::key,
    helpers::{Aided, Helpers, bit},
};

#[derive(Clone, Copy)]
pub struct Placed<'a> {
    pub player: &'a Player,
    pub at: Square,
}

#[derive(Clone, Copy)]
pub struct Contact<'a> {
    pub attacker: Placed<'a>,
    pub defender: Placed<'a>,
    pub active_team: TeamId,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Strength {
    pub attacker_st: i32,
    pub defender_st: i32,
}

fn near_places(board: &Board, at: Square) -> u64 {
    let near = board
        .ground
        .open
        .near(key(at))
        .filter_map(|cell| board.place_at(cell));
    near.fold(0, |near, place| near | bit(place))
}

struct Side<'a> {
    subject: &'a Player,
    opponent: Placed<'a>,
    active_team: TeamId,
}

fn assists(board: &Board, helpers: &Helpers, side: &Side) -> i32 {
    let near_opponent = near_places(board, side.opponent.at);
    if near_opponent == 0 {
        return 0;
    }
    let place = |player: &Player| {
        board
            .everyone()
            .iter()
            .position(|held| held.id == player.id)
            .map_or(0, bit)
    };
    helpers.count(Aided {
        team: side.subject.team,
        subject: place(side.subject),
        opponent: place(side.opponent.player),
        near_opponent,
        active_team: side.active_team,
    })
}

#[must_use]
pub fn block_strengths(board: &Board, contact: Contact) -> Strength {
    let Contact {
        attacker,
        defender,
        active_team,
    } = contact;
    let has_cover = barricade_between(&board.game.format, attacker.at, defender.at);
    let helpers = board.helpers();
    let count = |subject, opponent| {
        assists(
            board,
            helpers,
            &Side {
                subject,
                opponent,
                active_team,
            },
        )
    };
    Strength {
        attacker_st: attacker.player.stats.get(Stat::St) + count(attacker.player, defender),
        defender_st: defender.player.stats.get(Stat::St)
            + i32::from(has_cover)
            + count(defender.player, attacker),
    }
}
