use super::marker::Marker;
use crate::{
    board_input::Table,
    stage::{Node, Point},
};
use core::cell::Cell;
use domain::ids::PlayerId;
use domain::{ids::TeamId, square::Square};

#[derive(Clone, Copy)]
pub(super) struct Held {
    pub(super) player: PlayerId,
    pub(super) from: Point,
}

pub(super) struct Pad {
    pub(super) table: Table,
    pub(super) marker: Marker,
    pub(super) spot: Cell<Option<Spot>>,
    pub(super) last: Cell<Option<Spot>>,
    pub(super) carried: Cell<Option<Held>>,
    pub(super) benched: Cell<Option<PlayerId>>,
}

#[derive(Clone, Copy, PartialEq)]
pub(super) enum Spot {
    Square(Square),
    Crew(TeamId, Node, Point),
    Bench(TeamId, Option<PlayerId>, Point),
}
