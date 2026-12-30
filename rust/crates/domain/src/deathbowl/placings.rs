use alloc::vec::Vec;

use crate::{game::Match, ids::TeamId};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Tally {
    pub team: TeamId,
    pub points: i32,
    pub touchdowns: i32,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Placing {
    pub tally: Tally,
    pub place: usize,
}

#[must_use]
pub fn placings(tallies: &[Tally]) -> Vec<Placing> {
    let place_of = |tally: &Tally| {
        tallies
            .iter()
            .filter(|other| other.points > tally.points)
            .count()
            .saturating_add(1)
    };
    let mut placed: Vec<Placing> = tallies
        .iter()
        .map(|tally| Placing {
            tally: *tally,
            place: place_of(tally),
        })
        .collect();
    placed.sort_by_key(|placing| placing.place);
    placed
}

#[must_use]
pub fn seat_placings(m: &Match) -> Vec<Placing> {
    let tally = |team| Tally {
        team,
        points: m.points.as_ref().map_or(0, |points| points.count(team)),
        touchdowns: m.score.count(team),
    };
    placings(&m.team_ids().map(tally).collect::<Vec<_>>())
}
