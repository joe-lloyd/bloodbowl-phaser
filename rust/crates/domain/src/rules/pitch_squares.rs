use alloc::vec::Vec;

use crate::{
    square::Square,
    variants::{Barricade, Format, ObstacleKind},
};

const RULER_STEPS: i32 = 8;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum PitchEdge {
    SidelineWall,
    Crowd,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum PushLanding {
    Pitch,
    Crowd,
    Wall,
    Pit,
}

#[must_use]
pub fn is_on_pitch(format: &Format, square: Square) -> bool {
    format.layout.is_inside(square)
}

#[must_use]
pub fn obstacle_kind_at(format: &Format, square: Square) -> Option<ObstacleKind> {
    format.layout.obstacle_at(square)
}

#[must_use]
pub fn is_standable_square(format: &Format, square: Square) -> bool {
    format.layout.is_playable(square)
}

fn crosses(barricade: Barricade, from: Square, to: Square) -> bool {
    from.x.min(to.x) == barricade.after_column
        && from.x.abs_diff(to.x) == 1
        && barricade.rows.holds(from.y)
        && barricade.rows.holds(to.y)
}

#[must_use]
pub fn barricade_between(format: &Format, from: Square, to: Square) -> bool {
    format
        .layout
        .barricades
        .iter()
        .any(|&barricade| crosses(barricade, from, to))
}

#[must_use]
pub const fn edge_crossed(format: &Format, to: Square) -> PitchEdge {
    let is_over_end_line = to.x < 0 || to.x >= format.layout.cols;
    if format.layout.has_walled_sidelines && !is_over_end_line {
        PitchEdge::SidelineWall
    } else {
        PitchEdge::Crowd
    }
}

#[must_use]
pub const fn is_wall_square(format: &Format, square: Square) -> bool {
    let layout = format.layout;
    layout.has_walled_sidelines
        && square.x >= 0
        && square.x < layout.cols
        && (square.y == -1 || square.y == layout.rows)
}

fn rounded(value: f64, near: i32) -> i32 {
    let middle = f64::from(near);
    if value < middle - 0.5 {
        near.saturating_sub(1)
    } else if value >= middle + 0.5 {
        near.saturating_add(1)
    } else {
        near
    }
}

#[derive(Clone, Copy)]
struct Mark {
    step: i32,
    steps: i32,
}

fn along(start: i8, end: i8, mark: Mark) -> i32 {
    let (start, delta) = (i32::from(start), i32::from(end) - i32::from(start));
    let near = start + (2 * delta * mark.step + mark.steps).div_euclid(2 * mark.steps);
    let share = f64::from(mark.step) / f64::from(mark.steps);
    rounded(f64::from(start) + f64::from(delta) * share, near)
}

#[must_use]
pub fn ruler_crosses_stall(format: &Format, from: Square, to: Square) -> bool {
    let is_stall = |kind| kind == Some(ObstacleKind::MarketStall);
    if !format
        .layout
        .obstacles
        .iter()
        .any(|obstacle| is_stall(Some(obstacle.kind)))
    {
        return false;
    }
    let steps = from.distance(to) * RULER_STEPS;
    (1..steps).any(|step| {
        let mark = Mark { step, steps };
        let square = Square::of(along(from.x, to.x, mark), along(from.y, to.y, mark));
        is_stall(obstacle_kind_at(format, square))
    })
}

#[must_use]
pub fn push_landing_at(format: &Format, from: Square, square: Square) -> PushLanding {
    if barricade_between(format, from, square) {
        PushLanding::Wall
    } else {
        landing_at(format, square)
    }
}

#[must_use]
pub fn landing_at(format: &Format, square: Square) -> PushLanding {
    if !is_on_pitch(format, square) {
        return match edge_crossed(format, square) {
            PitchEdge::SidelineWall => PushLanding::Wall,
            PitchEdge::Crowd => PushLanding::Crowd,
        };
    }
    match obstacle_kind_at(format, square) {
        None => PushLanding::Pitch,
        Some(ObstacleKind::SewerPit) => PushLanding::Pit,
        Some(ObstacleKind::MarketStall) => PushLanding::Wall,
    }
}

#[must_use]
pub fn is_open_push_square(format: &Format, from: Square, to: Square) -> bool {
    is_standable_square(format, to) && !barricade_between(format, from, to)
}

pub(crate) fn ring_around(from: Square, distance: i32) -> impl Iterator<Item = Square> {
    (-distance..=distance)
        .flat_map(move |y| (-distance..=distance).map(move |x| (x, y)))
        .filter(move |(x, y)| x.abs().max(y.abs()) == distance)
        .map(move |(x, y)| Square::of(from.column() + x, from.row() + y))
}

#[must_use]
pub fn free_neighbours(
    format: &Format,
    from: Square,
    is_occupied: impl Fn(Square) -> bool,
) -> Vec<Square> {
    ring_around(from, 1)
        .filter(|&square| is_standable_square(format, square) && !is_occupied(square))
        .collect()
}

#[must_use]
pub fn nearest_free_square(
    format: &Format,
    from: Square,
    is_occupied: impl Fn(Square) -> bool,
) -> Option<Square> {
    let reach = i32::from(format.layout.cols.max(format.layout.rows));
    (1..=reach)
        .flat_map(|distance| ring_around(from, distance))
        .find(|&square| is_standable_square(format, square) && !is_occupied(square))
}
