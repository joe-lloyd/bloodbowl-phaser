use alloc::vec::Vec;

use domain::variants::Layout;

use super::detour::{detour, is_segment_clear};
use crate::{
    iso::grid_point_to_pixel,
    maths::{floor, hypot, whole},
    stage::Point,
};

const ALONG: Point = grid_point_to_pixel(1.0, 0.0);
const WALL_SIDE_LANE: f64 = 0.2;
const LONGEST_STEP: f64 = 55.0;
const NEARLY_THE_SAME: f64 = 0.01;

#[derive(Clone, Copy)]
pub(super) struct Bearing {
    dx: f64,
    dy: f64,
    squash: f64,
    length: f64,
}

pub(crate) struct SidelineExit {
    pub(crate) terrain: &'static Layout,
    pub(crate) gate_x: Option<f64>,
}

impl Bearing {
    pub(super) fn new(from: Point, to: Point) -> Self {
        let (dx, dy) = (to.x - from.x, to.y - from.y);
        let squash = ALONG.y / ALONG.x;
        Self {
            dx,
            dy,
            squash,
            length: hypot(dx, dy / squash),
        }
    }

    pub(super) fn project(&self, along: f64, across: f64) -> Point {
        let Self {
            dx,
            dy,
            squash,
            length,
        } = self;
        Point::new(
            (along * dx - (across * dy) / squash) / length,
            (along * dy + across * dx * squash) / length,
        )
    }
}

fn world_to_board(at: Point) -> Point {
    let (across, down) = (at.x / ALONG.x, at.y / ALONG.y);
    Point::new(f64::midpoint(across, down), (down - across) / 2.0)
}

fn lanes(rows: f64, seat: Point) -> (f64, f64) {
    if seat.y < 0.0 {
        (-0.5, WALL_SIDE_LANE)
    } else {
        (rows + 0.5, rows - WALL_SIDE_LANE)
    }
}

fn straight_corners(player: Point, seat: Point, exit: &SidelineExit) -> Vec<Point> {
    let rows = f64::from(exit.terrain.rows);
    let (lane, inside) = lanes(rows, seat);
    let outside = Point::new(seat.x, lane);
    let Some(gate) = exit.gate_x else {
        return Vec::from([Point::new(player.x, lane), outside]);
    };
    Vec::from([
        Point::new(player.x, inside),
        Point::new(gate, inside),
        Point::new(gate, lane),
        outside,
    ])
}

fn exit_corners(player: Point, seat: Point, exit: &SidelineExit) -> Vec<Point> {
    let corners = straight_corners(player, seat, exit);
    let split = corners.len().saturating_sub(2);
    let (on_pitch, off_pitch) = corners.split_at(split);
    let Some(gate) = on_pitch.last() else {
        return corners;
    };
    let walked: Vec<Point> = [player].iter().chain(on_pitch).copied().collect();
    let is_clear = |[from, to]: &[Point; 2]| is_segment_clear(exit.terrain, (*from, *to));
    if walked.array_windows().all(is_clear) {
        return corners;
    }
    match detour(exit.terrain, (player, *gate)) {
        Some(around) => around.iter().chain(off_pitch).copied().collect(),
        None => corners,
    }
}

pub(crate) fn pitch_exit_route(from: Point, to: Point, exit: &SidelineExit) -> Vec<Point> {
    let corners = exit_corners(world_to_board(from), world_to_board(to), exit);
    let corners = corners
        .into_iter()
        .map(|corner| grid_point_to_pixel(corner.x, corner.y));
    let all: Vec<Point> = [from].into_iter().chain(corners).chain([to]).collect();
    let mut previous: Option<Point> = None;
    let mut route = all;
    route.retain(|at| {
        let before = previous.replace(*at);
        before.is_none_or(|before| hypot(at.x - before.x, at.y - before.y) > NEARLY_THE_SAME)
    });
    route
}

pub(crate) fn pitch_entry_route(door: Point, to: Point, exit: &SidelineExit) -> Vec<Point> {
    let (door, to) = (world_to_board(door), world_to_board(to));
    let (lane, inside) = lanes(f64::from(exit.terrain.rows), door);
    let gate = exit.gate_x.into_iter();
    let gate = gate.flat_map(|gate| [Point::new(gate, lane), Point::new(gate, inside)]);
    let mut route: Vec<Point> = [door].into_iter().chain(gate).collect();
    let last = route.last().copied().unwrap_or(door);
    let around = if is_segment_clear(exit.terrain, (last, to)) {
        None
    } else {
        detour(exit.terrain, (last, to))
    };
    route.extend(around.unwrap_or_else(|| Vec::from([to])));
    let corners = route.into_iter();
    corners
        .map(|corner| grid_point_to_pixel(corner.x, corner.y))
        .collect()
}

pub(super) fn walking_steps(route: &[Point]) -> Vec<Point> {
    let legs = route.array_windows().flat_map(|[from, to]| {
        let length = hypot(to.x - from.x, to.y - from.y);
        let steps = whole(-floor(-length / LONGEST_STEP)).max(1);
        (1..=steps).map(move |step| {
            let share = f64::from(step) / f64::from(steps);
            Point::new(
                from.x + (to.x - from.x) * share,
                from.y + (to.y - from.y) * share,
            )
        })
    });
    legs.collect()
}

#[cfg(test)]
mod tests {
    use alloc::{format, string::String, vec::Vec};

    use domain::variants::Format;

    use super::{SidelineExit, pitch_exit_route, walking_steps};
    use crate::iso::grid_point_to_pixel;

    fn route(gate_x: Option<f64>) -> (Vec<String>, usize) {
        let terrain = Format::of(None, None).layout;
        let [from, to] = [(9.5, 4.5), (6.0, -1.5)].map(|(x, y)| grid_point_to_pixel(x, y));
        let route = pitch_exit_route(from, to, &SidelineExit { terrain, gate_x });
        let told = route.iter().map(|at| format!("{:.2} {:.2}", at.x, at.y));
        (told.collect(), walking_steps(&route).len())
    }

    #[test]
    fn a_player_walks_to_the_sideline_and_then_along_it() {
        let (points, steps) = route(None);
        let ends = [
            "247.49 346.48",
            "494.97 222.74",
            "321.73 136.12",
            "371.23 111.37",
        ];
        assert_eq!(
            (points.as_slice(), steps),
            (ends.map(String::from).as_slice(), 12)
        );
    }

    #[test]
    fn a_walled_sideline_is_left_through_its_gate() {
        let (points, steps) = route(Some(8.0));
        let through_the_gate = ["460.33 240.06", "386.08 202.94", "420.73 185.62"];
        assert_eq!(points[1..4], through_the_gate);
        assert_eq!((points.len(), steps), (6, 13));
    }
}
