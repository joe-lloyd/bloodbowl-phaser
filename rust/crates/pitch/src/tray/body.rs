use alloc::vec::Vec;
use domain::dice::Dice;

use super::{
    shape::{Contact, Solid},
    space::{Rotation, Vector, X, Y, Z},
};

const STEP: f64 = 1.0 / 120.0;
const FRICTION: f64 = 0.25;
const HANDFUL: u8 = 7;

pub(super) struct Body<'a> {
    shape: &'a Solid,
    pub(super) centre: Vector,
    rotation: Rotation,
    velocity: Vector,
    spin: Vector,
    impact: f64,
    quiet: u16,
}

fn bounce(speed: f64) -> f64 {
    if speed > 1.5 { speed * 1.42 } else { speed }
}

impl<'a> Body<'a> {
    pub(super) fn launch(shape: &'a Solid, (index, count): (u8, u8), dice: &mut Dice) -> Self {
        let mut sample = || f64::from(dice.bits()) / 4_294_967_296.0 - 0.5;
        let is_crowded = count > HANDFUL;
        let way = if is_crowded && index % 2 == 1 {
            -1.0
        } else {
            1.0
        };
        let (index, count) = if is_crowded {
            (index / 2, count / 2)
        } else {
            (index, count)
        };
        let height = 2.2 + f64::from(index) * 1.1;
        let across = (f64::from(index) - f64::from(count - 1) * 0.5) * 1.3;
        let centre = Vector(-3.1 * way, height, (across + sample()).clamp(-1.3, 1.3));
        let velocity = Vector(
            (8.0 + sample() * 4.0) * way,
            -1.0 + sample() * 2.0,
            sample() * 4.0,
        );
        let spin = Vector(sample(), sample(), sample()) * 30.0;
        let rotation = Rotation::new(Vector(sample(), sample(), sample()), sample());
        Self {
            shape,
            centre,
            rotation,
            velocity,
            spin,
            impact: 0.0,
            quiet: 0,
        }
    }

    fn at(&self, arm: Vector) -> Vector {
        self.velocity + self.spin.cross(arm)
    }

    fn resistance(&self, arm: Vector, axis: Vector) -> f64 {
        1.0 + self.shape.inverse_inertia * arm.cross(axis).squared()
    }

    fn impulse(&mut self, arm: Vector, push: Vector) {
        self.velocity = self.velocity + push;
        self.spin = self.spin + arm.cross(push) * self.shape.inverse_inertia;
    }

    fn hit(&mut self, speed: f64) {
        if speed > 1.5 {
            self.impact = self.impact.max((speed / 12.0).min(1.0));
        }
    }

    fn strike(&mut self, arm: Vector, normal: Vector) {
        let speed = -self.at(arm).dot(normal);
        if speed <= 0.0 {
            return;
        }
        self.hit(speed);
        let push = bounce(speed) / self.resistance(arm, normal);
        self.impulse(arm, normal * push);
        let moving = self.at(arm);
        let tangent = (moving - normal * moving.dot(normal)).unit();
        let drag = moving.dot(tangent) / self.resistance(arm, tangent);
        self.impulse(arm, tangent * -drag.min(FRICTION * push));
    }

    fn wall(&mut self, normal: Vector, offset: f64) {
        let height = self.centre.dot(normal) + offset;
        if height > 0.9 {
            return;
        }
        let mut depth: f64 = 0.0;
        for point in &self.shape.points {
            let arm = self.rotation.rotate(*point);
            let slop = -height - arm.dot(normal);
            if slop >= -0.001 {
                depth = depth.max(slop);
                self.strike(arm, normal);
            }
        }
        self.centre = self.centre + normal * depth;
    }

    pub(super) fn advance(&mut self) {
        self.velocity = self.velocity * 0.9999 - Y * (32.0 * STEP);
        self.spin = self.spin * 0.9999;
        self.centre = self.centre + self.velocity * STEP;
        self.rotation = self.rotation.advance(self.spin * STEP);
    }

    pub(super) fn confine(&mut self) {
        self.wall(Y, 0.0);
        self.wall(X, 4.0);
        self.wall(X * -1.0, 4.0);
        self.wall(Z, 2.2);
        self.wall(Z * -1.0, 2.2);
    }

    pub(super) fn collide(&mut self, other: &mut Body<'_>) {
        let gap = other.centre - self.centre;
        if gap.squared() > 3.0 {
            return;
        }
        let first = self.shape.oriented(self.rotation);
        let second = other.shape.oriented(other.rotation);
        let Some(hit) = first.overlap(&second, gap) else {
            return;
        };
        self.resolve(other, &hit);
    }

    fn resolve(&mut self, other: &mut Body<'_>, hit: &Contact) {
        let gap = other.centre - self.centre;
        let normal = hit.normal;
        let offset = normal * (hit.depth * 0.5);
        self.centre = self.centre - offset;
        other.centre = other.centre + offset;
        let (here, there) = (hit.point, hit.point - gap);
        let closing = self.at(here) - other.at(there);
        let speed = closing.dot(normal);
        if speed <= 0.0 {
            return;
        }
        self.hit(speed);
        other.hit(speed);
        let resistance = |axis| self.resistance(here, axis) + other.resistance(there, axis);
        let tangent = (closing - normal * speed).unit();
        let push = bounce(speed) / resistance(normal);
        let drag = closing.dot(tangent) / resistance(tangent);
        let impulse = normal * push + tangent * drag.min(FRICTION * push);
        self.impulse(here, impulse * -1.0);
        other.impulse(there, impulse);
    }

    pub(super) fn rest(&mut self) -> bool {
        if self.velocity.squared() + self.spin.squared() < 0.04 {
            self.quiet = self.quiet.saturating_add(1);
        } else {
            self.quiet = 0;
        }
        self.quiet >= 30
    }

    pub(super) fn face(&self) -> Option<u8> {
        self.shape.face(self.rotation)
    }

    pub(super) fn record(&mut self, frames: &mut Vec<f64>) {
        let Vector(x, y, z) = self.centre;
        let Vector(qx, qy, qz) = self.rotation.axis;
        frames.extend([x, y, z, qx, qy, qz, self.rotation.real, self.impact]);
        self.impact = 0.0;
    }
}
