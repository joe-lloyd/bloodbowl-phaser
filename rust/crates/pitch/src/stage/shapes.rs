use alloc::{vec, vec::Vec};
use core::f64::consts::{FRAC_PI_2, PI, TAU};

use super::{
    colour::{Paint, Stroke},
    geometry::{Point, Size},
    mesh::{Ends, Mesh},
    pen::{Arc, arc_points, ellipse_points},
};
use crate::maths::{cos, sin};

const ELLIPSE_POINTS: u32 = 64;

#[derive(Clone, Copy, Debug)]
pub struct Star {
    pub points: u32,
    pub inner: f64,
    pub outer: f64,
}

pub(super) struct Shape {
    pub(super) size: Size,
    pub(super) mesh: Mesh,
    pub(super) fill: Option<Paint>,
    pub(super) stroke: Option<Stroke>,
    path: Vec<Point>,
}

impl Shape {
    fn new(size: Size, path: Vec<Point>) -> Self {
        Self {
            size,
            mesh: Mesh::default(),
            fill: None,
            stroke: None,
            path,
        }
    }

    pub(super) fn ellipse(size: Size) -> Self {
        let path = ellipse_points(size, ELLIPSE_POINTS)
            .map(|at| Point::new(size.width / 2.0 + at.x, size.height / 2.0 + at.y))
            .collect();
        Self::new(size, path)
    }

    pub(super) fn circle(radius: f64) -> Self {
        let mut path = arc_points(Arc {
            centre: Point::new(radius, radius),
            radius,
            from: 0.0,
            to: TAU,
        });
        path.extend(path.first().copied());
        Self::new(Size::new(radius * 2.0, radius * 2.0), path)
    }

    pub(super) fn rectangle(size: Size) -> Self {
        let path = vec![
            Point::new(0.0, 0.0),
            Point::new(size.width, 0.0),
            Point::new(size.width, size.height),
            Point::new(0.0, size.height),
            Point::new(0.0, 0.0),
        ];
        Self::new(size, path)
    }

    pub(super) fn polygon(points: &[Point]) -> Self {
        let span = |along: fn(&Point) -> f64| {
            let low = points.iter().map(along).fold(f64::INFINITY, f64::min);
            let high = points.iter().map(along).fold(f64::NEG_INFINITY, f64::max);
            (high - low).max(0.0)
        };
        let size = Size::new(span(|at| at.x), span(|at| at.y));
        Self::new(size, points.iter().chain(points.first()).copied().collect())
    }

    pub(super) fn star(star: Star) -> Self {
        let Star {
            points,
            inner,
            outer,
        } = star;
        let path = (0..=points * 2)
            .map(|index| {
                let angle = 3.0 * FRAC_PI_2 + PI * f64::from(index) / f64::from(points);
                let radius = if index % 2 == 0 { outer } else { inner };
                Point::new(outer + cos(angle) * radius, outer + sin(angle) * radius)
            })
            .collect();
        Self::new(Size::new(outer * 2.0, outer * 2.0), path)
    }

    pub(super) fn redraw(&mut self) {
        self.mesh.clear();
        if let Some(paint) = self.fill {
            self.mesh.fill(&self.path, paint);
        }
        if let Some(line) = self.stroke {
            self.mesh.stroke(&self.path, line, Ends::Joined);
        }
    }
}
