use alloc::vec::Vec;

use crate::{
    figures::{Facing, facing_for_step},
    maths::{hypot, lerp},
    stage::Point,
};

#[derive(Clone, Debug)]
pub(super) struct Route {
    points: Vec<Point>,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub(super) struct Step {
    pub(super) at: Point,
    pub(super) facing: Facing,
}

fn ground_between(from: Point, to: Point) -> f64 {
    hypot(to.x - from.x, (to.y - from.y) * 2.0)
}

fn toward(from: Point, to: Point, share: f64) -> Point {
    Point::new(lerp(from.x, to.x, share), lerp(from.y, to.y, share))
}

impl Route {
    pub(super) fn through(points: Vec<Point>) -> Self {
        Self { points }
    }

    fn legs(&self) -> impl DoubleEndedIterator<Item = (Point, Point, f64)> {
        let legs = self.points.array_windows();
        let legs = legs.map(|[from, to]| (*from, *to, ground_between(*from, *to)));
        legs.filter(|(_, _, length)| *length > 0.0)
    }

    pub(super) fn length(&self) -> f64 {
        self.legs().map(|(_, _, length)| length).sum()
    }

    pub(super) fn start(&self) -> Point {
        self.points.first().copied().unwrap_or_default()
    }

    pub(super) fn end(&self) -> Point {
        self.points.last().copied().unwrap_or_default()
    }

    pub(super) fn back(mut self) -> Self {
        self.points.reverse();
        self
    }

    pub(super) fn and_on(mut self, distance: f64) -> Self {
        let last = self.legs().next_back();
        let further = last.map(|(from, to, length)| toward(from, to, 1.0 + distance / length));
        self.points.extend(further);
        self
    }

    pub(super) fn step(&self, distance: f64) -> Step {
        let mut left = distance.max(0.0);
        let mut step = Step {
            at: self.start(),
            facing: Facing::S,
        };
        for (from, to, length) in self.legs() {
            step = Step {
                at: toward(from, to, (left / length).min(1.0)),
                facing: facing_for_step(from, to).unwrap_or(step.facing),
            };
            if left <= length {
                break;
            }
            left -= length;
        }
        step
    }
}
