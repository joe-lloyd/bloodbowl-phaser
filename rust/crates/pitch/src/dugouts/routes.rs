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

pub(super) struct SidelineExit {
    pub(super) terrain: &'static Layout,
    pub(super) gate_x: Option<f64>,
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

fn straight_corners(player: Point, seat: Point, exit: &SidelineExit) -> Vec<Point> {
    let rows = f64::from(exit.terrain.rows);
    let is_home = seat.y < 0.0;
    let lane = if is_home { -0.5 } else { rows + 0.5 };
    let outside = Point::new(seat.x, lane);
    let Some(gate) = exit.gate_x else {
        return Vec::from([Point::new(player.x, lane), outside]);
    };
    let inside = if is_home {
        WALL_SIDE_LANE
    } else {
        rows - WALL_SIDE_LANE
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

pub(super) fn pitch_exit_route(from: Point, to: Point, exit: &SidelineExit) -> Vec<Point> {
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

    use domain::{state::words::Venue, variants::Format};

    use super::{SidelineExit, pitch_exit_route, walking_steps, world_to_board};
    use crate::{iso::grid_point_to_pixel, stage::Point};

    fn route(venue: Option<Venue>, ends: [(f64, f64); 2], gate_x: Option<f64>) -> Vec<Point> {
        let terrain = Format::of(None, venue).layout;
        let [from, to] = ends.map(|(x, y)| grid_point_to_pixel(x, y));
        pitch_exit_route(from, to, &SidelineExit { terrain, gate_x })
    }

    fn told(route: &[Point]) -> Vec<String> {
        let squares = route.iter().map(|at| world_to_board(*at));
        squares
            .map(|at| format!("{:.2} {:.2}", at.x, at.y))
            .collect()
    }

    #[test]
    fn a_player_walks_to_the_sideline_and_then_along_it() {
        let home = route(None, [(9.5, 4.5), (6.0, -1.5)], None);
        assert_eq!(
            told(&home),
            ["9.50 4.50", "9.50 -0.50", "6.00 -0.50", "6.00 -1.50"]
        );
        assert_eq!(walking_steps(&home).len(), 9);
        let through_the_gate = route(None, [(9.5, 4.5), (6.0, -1.5)], Some(8.0));
        assert_eq!(
            told(&through_the_gate)[1..5],
            ["9.50 0.20", "8.00 0.20", "8.00 -0.50", "6.00 -0.50"]
        );
    }
}
