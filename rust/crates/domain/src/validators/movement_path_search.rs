use alloc::vec::Vec;

use super::movement_squares::{Grid, movement_neighbors};
use crate::{
    rules::{pitch_squares::barricade_between, square_set::SquareSet},
    skills::movement::{move_allowance, stand_up_cost},
    square::Square,
    state::{player::Player, words::Status},
    variants::Format,
};

const CROSS_WEIGHT: f64 = 0.001;
const BARRICADE_COST: i32 = 3;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum SearchMode {
    Safe,
    Direct,
}

#[derive(Clone, Copy)]
pub struct SearchInput<'a> {
    pub start: Square,
    pub end: Square,
    pub player: &'a Player,
    pub opponents: &'a [&'a Player],
    pub teammates: &'a [&'a Player],
    pub mode: SearchMode,
    pub movement_used: i32,
}

#[derive(Clone, Copy)]
struct Node {
    score: i32,
    estimate: f64,
    steps: i32,
    from: Option<Square>,
}

struct Search<'a> {
    format: &'a Format,
    input: SearchInput<'a>,
    nodes: Grid<Option<Node>>,
    zones: Grid<i32>,
    open: Vec<Square>,
    closed: SquareSet,
}

fn heuristic(node: Square, start: Square, end: Square) -> f64 {
    let (dx, dy) = (node.column() - end.column(), node.row() - end.row());
    let distance = dx.abs().max(dy.abs());
    let cross = dx * (start.row() - end.row()) - (start.column() - end.column()) * dy;
    f64::from(distance) + f64::from(cross.abs()) * CROSS_WEIGHT
}

fn zones_of(format: &Format, opponents: &[&Player]) -> Grid<i32> {
    let mut zones = Grid::new(format, 0);
    let standing = opponents
        .iter()
        .filter(|opponent| opponent.is(Status::Active));
    for square in standing
        .filter_map(|opponent| opponent.at)
        .flat_map(Square::around)
    {
        if let Some(count) = zones.get_mut(square) {
            *count += 1;
        }
    }
    zones
}

impl<'a> Search<'a> {
    fn new(format: &'a Format, input: SearchInput<'a>) -> Self {
        let SearchInput {
            start,
            end,
            player,
            opponents,
            teammates,
            ..
        } = input;
        let standing_up = if player.is(Status::Prone) {
            stand_up_cost(player)
        } else {
            0
        };
        let mut nodes = Grid::new(format, None);
        nodes.set(
            start,
            Some(Node {
                score: 0,
                estimate: heuristic(start, start, end),
                steps: input.movement_used + standing_up,
                from: None,
            }),
        );
        Self {
            format,
            input,
            nodes,
            zones: zones_of(format, opponents),
            open: Vec::from([start]),
            closed: opponents
                .iter()
                .chain(teammates)
                .filter_map(|player| player.at)
                .collect(),
        }
    }

    fn node(&self, square: Square) -> Option<Node> {
        self.nodes.get(square).flatten()
    }

    fn take_next(&mut self) -> Option<Square> {
        let nodes = &self.nodes;
        let estimate = |square: &Square| {
            nodes
                .get(*square)
                .flatten()
                .map_or(f64::INFINITY, |node| node.estimate)
        };
        self.open
            .sort_by(|a, b| estimate(a).total_cmp(&estimate(b)));
        (!self.open.is_empty()).then(|| self.open.remove(0))
    }

    fn step_cost(&self, from: Square, to: Square, steps: i32) -> i32 {
        let zones = self.zones.get(to).unwrap_or(0);
        let barricade = if barricade_between(self.format, from, to) {
            BARRICADE_COST
        } else {
            0
        };
        let rush = if steps > i32::from(self.input.player.stats.ma) {
            4
        } else {
            0
        };
        barricade
            + match self.input.mode {
                SearchMode::Safe => 1 + zones * 10 + rush,
                SearchMode::Direct => 100 + zones,
            }
    }

    fn expand(&mut self, current: Square, max_steps: i32) {
        self.closed.insert(current);
        let Some(node) = self.node(current).filter(|node| node.steps < max_steps) else {
            return;
        };
        let steps = node.steps + 1;
        for neighbor in movement_neighbors(self.format, current) {
            if !self.closed.has(neighbor) {
                let score = node.score + self.step_cost(current, neighbor, steps);
                let estimate =
                    f64::from(score) + heuristic(neighbor, self.input.start, self.input.end);
                self.relax(
                    neighbor,
                    Node {
                        score,
                        estimate,
                        steps,
                        from: Some(current),
                    },
                );
            }
        }
    }

    fn relax(&mut self, square: Square, node: Node) {
        let known = self.node(square);
        if known.is_some_and(|known| node.score >= known.score) {
            return;
        }
        if known.is_none() {
            self.open.push(square);
        }
        self.nodes.set(square, Some(node));
    }

    fn reconstruct(&self, end: Square) -> Vec<Square> {
        let before = |square: &Square| self.node(*square).and_then(|node| node.from);
        let mut path: Vec<Square> = core::iter::successors(Some(end), before).collect();
        path.reverse();
        path
    }
}

#[must_use]
pub fn find(format: &Format, input: SearchInput) -> Vec<Square> {
    let max_steps = move_allowance(input.player);
    let mut search = Search::new(format, input);
    while let Some(current) = search.take_next() {
        if current == input.end {
            return search.reconstruct(current);
        }
        search.expand(current, max_steps);
    }
    Vec::new()
}
