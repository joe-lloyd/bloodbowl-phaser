use alloc::{vec, vec::Vec};

use super::movement_squares::{Grid, ReachableSquare, movement_neighbors};
use crate::{
    rules::{
        jump::{
            JUMP_COST, LegalJumpTargetsArgs, legal_jump_targets, may_jump_anything,
            push_back_squares,
        },
        pitch_squares::is_standable_square,
        square_set::SquareSet,
    },
    skills::movement::move_allowance,
    square::Square,
    state::{player::Player, words::Status},
    variants::Format,
};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum MoveReach {
    Walk,
    Jump,
    Step,
}

#[derive(Clone, Copy)]
pub struct JumpSearch<'a> {
    pub player: &'a Player,
    pub start: Square,
    pub others: &'a [&'a Player],
}

const UNSEEN: i32 = i32::MAX;

struct Flood<'a> {
    format: &'a Format,
    search: JumpSearch<'a>,
    allowance: i32,
    can_jump_anything: bool,
    blocked: SquareSet,
    downed: Vec<Square>,
    takeoff: SquareSet,
    costs: Grid<i32>,
    order: Vec<Square>,
    buckets: Vec<Vec<Square>>,
}

fn downed_squares(others: &[&Player]) -> Vec<Square> {
    let is_down = |player: &&&Player| player.is(Status::Prone) || player.is(Status::Stunned);
    others
        .iter()
        .filter(is_down)
        .filter_map(|player| player.at)
        .collect()
}

impl<'a> Flood<'a> {
    fn new(format: &'a Format, search: JumpSearch<'a>) -> Self {
        let downed = downed_squares(search.others);
        let allowance = move_allowance(search.player);
        Self {
            format,
            search,
            allowance,
            can_jump_anything: may_jump_anything(search.player),
            blocked: search.others.iter().filter_map(|other| other.at).collect(),
            takeoff: downed.iter().copied().collect::<SquareSet>().beside(),
            downed,
            costs: Grid::new(format, UNSEEN),
            order: Vec::new(),
            buckets: vec![Vec::new(); usize::try_from(allowance + 1).unwrap_or(0)],
        }
    }

    fn landings(&self, from: Square) -> Vec<Square> {
        let JumpSearch { player, others, .. } = self.search;
        if self.can_jump_anything {
            let targets = legal_jump_targets(
                self.format,
                LegalJumpTargetsArgs {
                    player,
                    from,
                    players: others,
                },
            );
            return targets.into_iter().map(|target| target.dest).collect();
        }
        self.downed
            .iter()
            .filter(|over| over.is_beside(from))
            .flat_map(|&over| push_back_squares(from, over))
            .filter(|&to| is_standable_square(self.format, to) && !self.blocked.has(to))
            .collect()
    }

    fn settle(&mut self, square: Square, cost: i32) {
        let known = self.costs.get(square).unwrap_or(UNSEEN);
        if cost > self.allowance || known <= cost {
            return;
        }
        if known == UNSEEN {
            self.order.push(square);
        }
        self.costs.set(square, cost);
        if let Some(bucket) = usize::try_from(cost)
            .ok()
            .and_then(|place| self.buckets.get_mut(place))
        {
            bucket.push(square);
        }
    }

    fn expand(&mut self, from: Square, cost: i32) {
        for next in movement_neighbors(self.format, from) {
            if !self.blocked.has(next) {
                self.settle(next, cost + 1);
            }
        }
        if self.can_jump_anything || self.takeoff.has(from) {
            for to in self.landings(from) {
                self.settle(to, cost + JUMP_COST);
            }
        }
    }

    fn frontier(&mut self, cost: i32) -> Vec<Square> {
        let bucket = usize::try_from(cost)
            .ok()
            .and_then(|place| self.buckets.get_mut(place));
        bucket.map_or_else(Vec::new, core::mem::take)
    }
}

#[must_use]
pub fn reach_with_jumps(format: &Format, search: JumpSearch) -> Vec<ReachableSquare> {
    let mut flood = Flood::new(format, search);
    flood.settle(search.start, 0);
    for cost in 0..flood.allowance {
        for square in flood.frontier(cost) {
            if flood.costs.get(square) == Some(cost) {
                flood.expand(square, cost);
            }
        }
    }
    let costs = &flood.costs;
    let reached = flood.order.iter().skip(1);
    reached
        .map(|&square| ReachableSquare {
            square,
            cost: costs.get(square).unwrap_or(UNSEEN),
        })
        .collect()
}
