use core::ops::{Add, Mul, Sub};

use crate::maths::square_root;

#[derive(Clone, Copy, Default, Debug)]
pub(super) struct Vector(pub(super) f64, pub(super) f64, pub(super) f64);

pub(super) const X: Vector = Vector(1.0, 0.0, 0.0);
pub(super) const Y: Vector = Vector(0.0, 1.0, 0.0);
pub(super) const Z: Vector = Vector(0.0, 0.0, 1.0);

impl Add for Vector {
    type Output = Self;

    fn add(self, other: Self) -> Self {
        Self(self.0 + other.0, self.1 + other.1, self.2 + other.2)
    }
}

impl Sub for Vector {
    type Output = Self;

    fn sub(self, other: Self) -> Self {
        Self(self.0 - other.0, self.1 - other.1, self.2 - other.2)
    }
}

impl Mul<f64> for Vector {
    type Output = Self;

    fn mul(self, scale: f64) -> Self {
        Self(self.0 * scale, self.1 * scale, self.2 * scale)
    }
}

impl Vector {
    pub(super) fn dot(self, other: Self) -> f64 {
        self.0 * other.0 + self.1 * other.1 + self.2 * other.2
    }

    pub(super) fn cross(self, other: Self) -> Self {
        Self(
            self.1 * other.2 - self.2 * other.1,
            self.2 * other.0 - self.0 * other.2,
            self.0 * other.1 - self.1 * other.0,
        )
    }

    pub(super) fn squared(self) -> f64 {
        self.dot(self)
    }

    pub(super) fn unit(self) -> Self {
        self * square_root(self.squared()).max(1e-12).recip()
    }
}

#[derive(Clone, Copy, Debug)]
pub(super) struct Rotation {
    pub(super) axis: Vector,
    pub(super) real: f64,
}

impl Rotation {
    pub(super) fn new(axis: Vector, real: f64) -> Self {
        let factor = square_root(axis.squared() + real * real).recip();
        Self {
            axis: axis * factor,
            real: real * factor,
        }
    }

    pub(super) fn rotate(self, point: Vector) -> Vector {
        let tangent = self.axis.cross(point) * 2.0;
        point + tangent * self.real + self.axis.cross(tangent)
    }

    pub(super) fn advance(self, step: Vector) -> Self {
        let half = step * 0.5;
        let axis = self.axis + half * self.real + half.cross(self.axis);
        Self::new(axis, self.real - half.dot(self.axis))
    }
}
