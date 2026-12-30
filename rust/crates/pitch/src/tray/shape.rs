use alloc::{vec, vec::Vec};
use core::f64::consts::TAU;

use super::space::{Rotation, Vector, X, Y, Z};
use crate::maths::{cos, sin};

pub(super) struct Solid {
    pub(super) points: Vec<Vector>,
    normals: Vec<Vector>,
    edges: Vec<Vector>,
    pub(super) inverse_inertia: f64,
}

fn cube() -> Solid {
    let mut points = Vec::with_capacity(8);
    for x in [-0.5, 0.5] {
        for y in [-0.5, 0.5] {
            for z in [-0.5, 0.5] {
                points.push(Vector(x, y, z));
            }
        }
    }
    Solid {
        points,
        normals: vec![X, X * -1.0, Y, Y * -1.0, Z, Z * -1.0],
        edges: vec![X, Y, Z],
        inverse_inertia: 6.0,
    }
}

fn bipyramid(count: u8, radius: f64) -> Solid {
    let apex = Y * 0.78;
    let step = TAU / f64::from(count);
    let at = |angle| Vector(cos(angle) * radius, 0.0, sin(angle) * radius);
    let mut points = vec![apex, apex * -1.0];
    let mut normals = Vec::new();
    let mut edges = Vec::new();
    for index in 0..count {
        let angle = f64::from(index) * step;
        let point = at(angle);
        let next = at(angle + step);
        points.push(point);
        normals.push((next - apex).cross(point - apex).unit());
        edges.push(point - apex);
        if index < count / 2 {
            edges.push(next - point);
        }
    }
    normals.extend_from_within(..);
    for normal in normals.iter_mut().skip(usize::from(count)) {
        normal.1 = -normal.1;
    }
    Solid {
        points,
        normals,
        edges,
        inverse_inertia: 9.0,
    }
}

impl Solid {
    pub(super) fn new(sides: u8) -> Option<Self> {
        match sides {
            6 => Some(cube()),
            8 => Some(bipyramid(4, 0.78)),
            16 => Some(bipyramid(8, 0.65)),
            _ => None,
        }
    }

    pub(super) fn face(&self, rotation: Rotation) -> Option<u8> {
        let up = self
            .normals
            .iter()
            .enumerate()
            .map(|(index, normal)| (index, rotation.rotate(*normal).1));
        let (index, height) = up.max_by(|a, b| a.1.total_cmp(&b.1))?;
        u8::try_from(index).ok().filter(|_| height > 0.97)
    }

    pub(super) fn oriented(&self, rotation: Rotation) -> Self {
        let turn = |values: &[Vector]| values.iter().map(|v| rotation.rotate(*v)).collect();
        Self {
            points: turn(&self.points),
            normals: turn(&self.normals),
            edges: turn(&self.edges),
            inverse_inertia: self.inverse_inertia,
        }
    }

    fn extent(&self, axis: Vector) -> f64 {
        self.points.iter().map(|v| v.dot(axis)).fold(0.0, f64::max)
    }

    fn support(&self, direction: Vector) -> Vector {
        let edge = self.extent(direction) - 0.001;
        let mut sum = Vector::default();
        let mut count: f64 = 0.0;
        for point in &self.points {
            if point.dot(direction) >= edge {
                sum = sum + *point;
                count += 1.0;
            }
        }
        sum * count.max(1.0).recip()
    }

    pub(super) fn overlap(&self, other: &Self, gap: Vector) -> Option<Contact> {
        let across = self
            .edges
            .iter()
            .flat_map(|edge| other.edges.iter().map(move |next| edge.cross(*next)));
        let faces = self.normals.iter().chain(&other.normals).copied();
        let mut depth = f64::INFINITY;
        let mut normal = X;
        for axis in faces.chain(across).filter(|axis| axis.squared() > 1e-10) {
            let axis = axis.unit();
            let delta = axis.dot(gap);
            let penetration = self.extent(axis) + other.extent(axis) - delta.abs();
            if penetration <= 0.0 {
                return None;
            }
            if penetration < depth {
                depth = penetration;
                normal = if delta < 0.0 { axis * -1.0 } else { axis };
            }
        }
        let point = (self.support(normal) + gap + other.support(normal * -1.0)) * 0.5;
        Some(Contact {
            normal,
            depth,
            point,
        })
    }
}

pub(super) struct Contact {
    pub(super) normal: Vector,
    pub(super) depth: f64,
    pub(super) point: Vector,
}
