use domain::{square::Square, variants::Layout};

use crate::{figures::Facing, iso::grid_point_to_pixel, maths::lerp, stage::Point};

#[derive(Clone, Copy)]
pub(super) struct Side {
    into: Square,
    outward: Square,
    along: Square,
}

#[derive(Clone, Copy)]
pub(super) struct Spot {
    pub(super) along: f64,
    pub(super) out: f64,
}

pub(super) const LOOSE_BALL: Spot = Spot::new(-0.15, 0.75);

impl Spot {
    pub(super) const fn new(along: f64, out: f64) -> Self {
        Self { along, out }
    }

    pub(super) fn between(self, to: Self, share: f64) -> Self {
        Self::new(
            lerp(self.along, to.along, share),
            lerp(self.out, to.out, share),
        )
    }
}

fn toward_middle(at: i8, length: i8) -> i8 {
    if i16::from(at) * 2 < i16::from(length) {
        1
    } else {
        -1
    }
}

impl Side {
    pub(super) fn of(layout: &Layout, from: Square, into: Square) -> Self {
        let across = Square::new(from.x, into.y);
        let direction = into.minus(from).direction();
        let (outward, along) = if layout.is_inside(across) {
            (
                Square::new(direction.x, 0),
                Square::new(0, toward_middle(into.y, layout.rows)),
            )
        } else {
            (
                Square::new(0, direction.y),
                Square::new(toward_middle(into.x, layout.cols), 0),
            )
        };
        Self {
            into,
            outward,
            along,
        }
    }

    pub(super) const fn edges(self, exit: Square) -> [Square; 3] {
        let outer = self.into.plus(self.outward);
        [
            exit,
            outer.minus(self.along),
            outer.plus(self.along).plus(self.along),
        ]
    }

    pub(super) fn offset(self, spot: Spot) -> Point {
        let axis = |along, out| f64::from(along) * spot.along + f64::from(out) * spot.out;
        Point::new(
            axis(self.along.x, self.outward.x),
            axis(self.along.y, self.outward.y),
        )
    }

    pub(super) fn at(self, spot: Spot) -> Point {
        let offset = self.offset(spot);
        grid_point_to_pixel(
            f64::from(self.into.x) + 0.5 + offset.x,
            f64::from(self.into.y) + 0.5 + offset.y,
        )
    }

    pub(super) fn facing(self, toward: Spot) -> Facing {
        let step = self.offset(toward);
        if step.x > 0.0 {
            Facing::E
        } else if step.x < 0.0 {
            Facing::W
        } else if step.y > 0.0 {
            Facing::S
        } else {
            Facing::N
        }
    }
}
