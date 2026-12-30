use domain::square::Square;

use crate::{maths::hypot, stage::Point};

#[derive(Clone, Copy)]
pub(super) struct Heading {
    pub(super) x: i32,
    pub(super) y: i32,
}

const GROUND_TILT: f64 = 2.0;
const SIDESTEP_COST: f64 = 2.2;
const WIDEST_SIDESTEP: f64 = 1.8;

pub(super) fn next_square(
    from: Square,
    heading: Heading,
    on_board: impl Fn(Square) -> bool,
) -> Option<Square> {
    let x = heading.x.saturating_add(heading.y).signum();
    let y = heading.y.saturating_sub(heading.x).signum();
    let step = Square::of(x, y);
    let straight = from.plus(step);
    if on_board(straight) {
        return Some(straight);
    }
    if step.x == 0 || step.y == 0 {
        return None;
    }
    let across = from.plus(Square::new(step.x, 0));
    if on_board(across) {
        return Some(across);
    }
    let down = from.plus(Square::new(0, step.y));
    on_board(down).then_some(down)
}

fn cost_of(from: Point, to: Point, heading: Heading) -> f64 {
    let length = hypot(f64::from(heading.x), f64::from(heading.y));
    let way_x = f64::from(heading.x) / length;
    let way_y = f64::from(heading.y) / length;
    let dx = to.x - from.x;
    let dy = (to.y - from.y) * GROUND_TILT;
    let ahead = dx * way_x + dy * way_y;
    let aside = (dy * way_x - dx * way_y).abs();
    if ahead < 1.0 || aside > ahead * WIDEST_SIDESTEP {
        f64::INFINITY
    } else {
        ahead + aside * SIDESTEP_COST
    }
}

pub(super) fn next_stop<T>(
    from: Point,
    heading: Heading,
    stops: impl Iterator<Item = (Point, T)>,
) -> Option<T> {
    let mut best_cost = f64::INFINITY;
    let mut best_stop = None;
    for (at, stop) in stops {
        let cost = cost_of(from, at, heading);
        if cost.is_nan() {
            return None;
        }
        if cost < best_cost {
            best_cost = cost;
            best_stop = Some(stop);
        }
    }
    best_cost.is_finite().then_some(best_stop).flatten()
}

#[cfg(test)]
mod tests {
    use crate::stage::Point;

    use super::{Heading, Square, next_square, next_stop};

    fn on_pitch(square: Square) -> bool {
        square.x >= 0 && square.x < 20 && square.y >= 0 && square.y < 11
    }

    #[test]
    fn moves_in_each_screen_direction() {
        let from = Square::new(5, 5);
        let cases = [
            (Heading { x: 1, y: 0 }, Square::new(6, 4)),
            (Heading { x: -1, y: 0 }, Square::new(4, 6)),
            (Heading { x: 0, y: -1 }, Square::new(4, 4)),
            (Heading { x: 0, y: 1 }, Square::new(6, 6)),
            (Heading { x: 1, y: 1 }, Square::new(6, 5)),
            (Heading { x: 1, y: -1 }, Square::new(5, 4)),
            (Heading { x: -1, y: 1 }, Square::new(5, 6)),
            (Heading { x: -1, y: -1 }, Square::new(4, 5)),
        ];
        for (heading, expected) in cases {
            assert_eq!(next_square(from, heading, on_pitch), Some(expected));
        }
    }

    #[test]
    fn follows_or_stops_at_the_pitch_edge() {
        let cases = [
            (
                Square::new(5, 0),
                Heading { x: 1, y: 0 },
                Some(Square::new(6, 0)),
            ),
            (Square::new(5, 0), Heading { x: 1, y: -1 }, None),
            (Square::new(0, 0), Heading { x: 0, y: -1 }, None),
        ];
        for (from, heading, expected) in cases {
            assert_eq!(next_square(from, heading, on_pitch), expected);
        }
    }

    #[test]
    fn finds_a_stop_in_the_heading_direction() {
        let stops = [
            (Point::new(50.0, 25.0), "beside"),
            (Point::new(100.0, 50.0), "far beside"),
            (Point::new(100.0, 0.0), "level"),
            (Point::new(0.0, 50.0), "below"),
        ];
        let cases = [
            (Heading { x: 1, y: 1 }, Some("beside")),
            (Heading { x: 1, y: 0 }, Some("level")),
            (Heading { x: 0, y: 1 }, Some("below")),
            (Heading { x: -1, y: 0 }, None),
        ];
        for (heading, expected) in cases {
            assert_eq!(
                next_stop(Point::new(0.0, 0.0), heading, stops.iter().copied(),),
                expected
            );
        }
    }

    #[test]
    fn keeps_the_first_stop_when_costs_tie() {
        let stops = [
            (Point::new(50.0, 10.0), "first"),
            (Point::new(50.0, -10.0), "second"),
        ];
        assert_eq!(
            next_stop(
                Point::new(0.0, 0.0),
                Heading { x: 1, y: 0 },
                stops.into_iter(),
            ),
            Some("first")
        );
    }
}
