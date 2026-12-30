use alloc::vec::Vec;

use super::{
    movement_path_search::{SearchInput, SearchMode, find},
    movement_squares::{
        ReachableSquare, movement_neighbors, movement_tackle_zones, occupied_square,
    },
};
use crate::{
    commands::MoveStep,
    rules::{
        barricades::{
            Crossing, CrossingAtArgs, PlanCrossingsArgs, RECKLESS_CROSSING_TARGET, crossing_at,
            plan_crossings, step_cost, step_square,
        },
        pitch_squares::is_standable_square,
        square_set::SquareSet,
    },
    skills::movement::{move_allowance, stand_up_cost},
    square::Square,
    state::{
        player::Player,
        words::{Stat, Status},
    },
    variants::Format,
};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum MovementRollKind {
    Dodge,
    Rush,
    Barricade,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct MovementRoll {
    pub kind: MovementRollKind,
    pub target: i32,
    pub modifiers: i32,
    pub square: Square,
}

#[derive(Clone, Debug, Default, PartialEq)]
pub struct MovementResult {
    pub valid: bool,
    pub path: Vec<MoveStep>,
    pub rolls: Vec<MovementRoll>,
    pub cost: i32,
}

#[derive(Clone, Copy)]
pub struct FindPathArgs<'a> {
    pub player: &'a Player,
    pub target: Square,
    pub opponents: &'a [&'a Player],
    pub teammates: &'a [&'a Player],
    pub movement_used: i32,
}

#[derive(Clone, Copy)]
pub struct ValidatePathArgs<'a> {
    pub player: &'a Player,
    pub path: &'a [MoveStep],
    pub opponents: &'a [&'a Player],
    pub teammates: &'a [&'a Player],
    pub movement_used: i32,
}

#[derive(Clone, Copy)]
pub struct FindReachableSquaresArgs<'a> {
    pub player: &'a Player,
    pub opponents: &'a [&'a Player],
    pub teammates: &'a [&'a Player],
}

pub type FindAdjacentSquaresArgs<'a> = FindReachableSquaresArgs<'a>;

#[must_use]
pub fn standing_cost(player: &Player) -> i32 {
    if player.is(Status::Prone) {
        stand_up_cost(player)
    } else {
        0
    }
}

fn found_path(format: &Format, start: Square, args: FindPathArgs) -> Vec<Square> {
    let FindPathArgs {
        player,
        target,
        opponents,
        teammates,
        movement_used,
    } = args;
    let search = |mode| {
        find(
            format,
            SearchInput {
                start,
                end: target,
                player,
                opponents,
                teammates,
                mode,
                movement_used,
            },
        )
    };
    let safe = search(SearchMode::Safe);
    if safe.is_empty() {
        search(SearchMode::Direct)
    } else {
        safe
    }
}

#[must_use]
pub fn find_path(format: &Format, args: FindPathArgs) -> MovementResult {
    let FindPathArgs {
        player,
        target,
        opponents,
        teammates,
        movement_used,
    } = args;
    let is_free = is_standable_square(format, target)
        && !occupied_square(target, opponents)
        && !occupied_square(target, teammates);
    let Some(start) = player.at.filter(|_| is_free) else {
        return MovementResult::default();
    };
    let found = found_path(format, start, args);
    let Some((&first, steps)) = found.split_first() else {
        return MovementResult::default();
    };
    let used = movement_used + standing_cost(player);
    let ma = player.stats.get(Stat::Ma);
    let mut path = Vec::from([MoveStep {
        x: first.column(),
        y: first.row(),
        reckless: None,
    }]);
    path.extend(plan_crossings(
        format,
        PlanCrossingsArgs {
            start: first,
            path: steps,
            used,
            ma,
        },
    ));
    validate_path(
        format,
        ValidatePathArgs {
            player,
            path: &path,
            opponents,
            teammates,
            movement_used,
        },
    )
}

fn blocked_squares(start: Square, args: FindReachableSquaresArgs) -> SquareSet {
    let occupants = args
        .opponents
        .iter()
        .chain(args.teammates)
        .filter_map(|player| player.at);
    occupants.chain([start]).collect()
}

struct Flood<'a> {
    format: &'a Format,
    blocked: SquareSet,
}

impl Flood<'_> {
    fn spread(&mut self, from: ReachableSquare, queue: &mut Vec<ReachableSquare>) {
        for square in movement_neighbors(self.format, from.square) {
            if !self.blocked.has(square) {
                self.blocked.insert(square);
                queue.push(ReachableSquare {
                    square,
                    cost: from.cost + 1,
                });
            }
        }
    }
}

#[must_use]
pub fn find_reachable_squares(
    format: &Format,
    args: FindReachableSquaresArgs,
) -> Vec<ReachableSquare> {
    let Some(start) = args.player.at.filter(|&at| is_standable_square(format, at)) else {
        return Vec::new();
    };
    let max_movement = move_allowance(args.player);
    let mut flood = Flood {
        format,
        blocked: blocked_squares(start, args),
    };
    let mut queue = Vec::from([ReachableSquare {
        square: start,
        cost: 0,
    }]);
    let mut place = 0;
    while let Some(current) = queue
        .get(place)
        .copied()
        .filter(|current| current.cost < max_movement)
    {
        flood.spread(current, &mut queue);
        place += 1;
    }
    queue.remove(0);
    queue
}

#[must_use]
pub fn find_adjacent_squares(
    format: &Format,
    args: FindAdjacentSquaresArgs,
) -> Vec<ReachableSquare> {
    let mut adjacent = Vec::new();
    let start = args
        .player
        .at
        .filter(|&at| is_standable_square(format, at) && move_allowance(args.player) > 0);
    if let Some(start) = start {
        let mut flood = Flood {
            format,
            blocked: blocked_squares(start, args),
        };
        flood.spread(
            ReachableSquare {
                square: start,
                cost: 0,
            },
            &mut adjacent,
        );
    }
    adjacent
}

struct Walk<'a> {
    format: &'a Format,
    args: ValidatePathArgs<'a>,
    steps: i32,
    result: MovementResult,
}

impl Walk<'_> {
    fn is_valid_step(&self, from: Square, to: Square) -> bool {
        to.is_beside(from)
            && is_standable_square(self.format, to)
            && !occupied_square(to, self.args.opponents)
            && !occupied_square(to, self.args.teammates)
            && self.steps <= move_allowance(self.args.player)
    }

    fn roll(&mut self, kind: MovementRollKind, target: i32, square: Square) {
        self.result.rolls.push(MovementRoll {
            kind,
            target,
            modifiers: 0,
            square,
        });
    }

    fn roll_for(&mut self, from: Square, to: Square) {
        let ValidatePathArgs {
            player, opponents, ..
        } = self.args;
        if movement_tackle_zones(from, opponents) > 0 {
            self.result.rolls.push(MovementRoll {
                kind: MovementRollKind::Dodge,
                target: player.stats.get(Stat::Ag),
                modifiers: -movement_tackle_zones(to, opponents),
                square: to,
            });
        }
        if self.steps > player.stats.get(Stat::Ma) {
            self.roll(MovementRollKind::Rush, self.format.rules.rush_target, to);
        }
    }

    fn step(&mut self, from: Square, step: &MoveStep) {
        let to = step_square(step);
        let ma = self.args.player.stats.get(Stat::Ma);
        let crossing = crossing_at(
            self.format,
            CrossingAtArgs {
                from,
                step,
                used: self.steps,
                ma,
            },
        );
        self.steps += 1;
        self.result.valid = self.result.valid && self.is_valid_step(from, to);
        self.roll_for(from, to);
        if crossing == Some(Crossing::Reckless) {
            self.roll(MovementRollKind::Barricade, RECKLESS_CROSSING_TARGET, to);
        }
        self.steps += step_cost(crossing) - 1;
    }
}

#[must_use]
pub fn validate_path(format: &Format, args: ValidatePathArgs) -> MovementResult {
    let steps = args.path.get(1..).unwrap_or_default();
    let mut walk = Walk {
        format,
        args,
        steps: args.movement_used + standing_cost(args.player),
        result: MovementResult {
            valid: true,
            path: steps.to_vec(),
            rolls: Vec::new(),
            cost: i32::try_from(args.path.len())
                .unwrap_or(i32::MAX)
                .saturating_sub(1),
        },
    };
    for (from, to) in args.path.iter().zip(steps) {
        walk.step(step_square(from), to);
    }
    walk.result
}
