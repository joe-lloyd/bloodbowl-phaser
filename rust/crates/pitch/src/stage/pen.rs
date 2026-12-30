use alloc::{vec, vec::Vec};
use core::{
    f64::consts::{FRAC_PI_2, PI, TAU},
    mem,
};

use super::{
    colour::{Paint, Stroke},
    geometry::{Point, Rect, Size},
    mesh::{Ends, Mesh},
};
use crate::maths::{cos, sin};

const ARC_STEP: f64 = 0.01;
const ELLIPSE_POINTS: u32 = 32;

#[derive(Clone, Copy, Debug)]
pub struct Arc {
    pub centre: Point,
    pub radius: f64,
    pub from: f64,
    pub to: f64,
}

pub struct Pen {
    mesh: Mesh,
    paths: Vec<Vec<Point>>,
    fill: Paint,
    line: Stroke,
    ends: Ends,
}

impl Default for Pen {
    fn default() -> Self {
        Self {
            mesh: Mesh::default(),
            paths: Vec::new(),
            fill: Paint::default(),
            line: Stroke::new(1.0, 0, 0.0),
            ends: Ends::Open,
        }
    }
}

pub(super) fn ellipse_points(size: Size, count: u32) -> impl Iterator<Item = Point> {
    (0..=count).map(move |index| {
        let angle = TAU * f64::from(index % count) / f64::from(count);
        Point::new(
            size.width / 2.0 * cos(angle),
            size.height / 2.0 * sin(angle),
        )
    })
}

pub(super) fn arc_points(arc: Arc) -> Vec<Point> {
    let turn = arc.to - arc.from;
    let turn = if turn < 0.0 {
        TAU + turn % TAU
    } else {
        turn.min(TAU)
    };
    let at = |share: f64| {
        let angle = turn * share + arc.from;
        Point::new(
            arc.centre.x + cos(angle) * arc.radius,
            arc.centre.y + sin(angle) * arc.radius,
        )
    };
    let mut points = vec![at(0.0)];
    let mut share = ARC_STEP;
    while share < 1.0 {
        points.push(at(share));
        share += ARC_STEP;
    }
    points.push(at(1.0));
    points
}

fn rounded_corners(rect: Rect, radius: f64) -> [Arc; 4] {
    let (left, right) = (rect.x + radius, rect.right() - radius);
    let (top, bottom) = (rect.y + radius, rect.bottom() - radius);
    let corner = |x: f64, y: f64, from: f64| Arc {
        centre: Point::new(x, y),
        radius,
        from,
        to: from + FRAC_PI_2,
    };
    [
        corner(right, top, -FRAC_PI_2),
        corner(right, bottom, 0.0),
        corner(left, bottom, FRAC_PI_2),
        corner(left, top, -PI),
    ]
}

impl Pen {
    pub(super) const fn mesh(&self) -> &Mesh {
        &self.mesh
    }

    pub fn clear(&mut self) {
        let mut mesh = mem::take(&mut self.mesh);
        mesh.clear();
        *self = Self {
            mesh,
            ..Self::default()
        };
    }

    pub const fn fill_style(&mut self, color: u32, alpha: f64) {
        self.fill = Paint::new(color, alpha);
    }

    pub const fn line_style(&mut self, width: f64, color: u32, alpha: f64) {
        self.line = Stroke::new(width, color, alpha);
    }

    pub fn begin_path(&mut self) {
        self.paths.clear();
        self.ends = Ends::Open;
    }

    pub fn move_to(&mut self, at: impl Into<Point>) {
        self.paths.push(vec![at.into()]);
    }

    pub fn line_to(&mut self, at: impl Into<Point>) {
        self.extend([at.into()]);
    }

    pub fn arc(&mut self, arc: Arc) {
        self.extend(arc_points(arc));
    }

    fn extend(&mut self, points: impl IntoIterator<Item = Point>) {
        match self.paths.last_mut() {
            Some(path) => path.extend(points),
            None => self.paths.push(points.into_iter().collect()),
        }
    }

    pub fn close_path(&mut self) {
        self.ends = Ends::Joined;
        if let Some(path) = self.paths.last_mut() {
            path.extend(path.first().copied());
        }
    }

    pub fn fill_path(&mut self) {
        for path in &self.paths {
            self.mesh.fill(path, self.fill);
        }
    }

    pub fn stroke_path(&mut self) {
        for path in &self.paths {
            self.mesh.stroke(path, self.line, self.ends);
        }
    }

    pub fn line_between(&mut self, from: impl Into<Point>, to: impl Into<Point>) {
        self.mesh
            .stroke(&[from.into(), to.into()], self.line, Ends::Open);
    }

    pub fn fill_points(&mut self, points: &[Point]) {
        self.mesh.fill(points, self.fill);
    }

    pub fn stroke_points(&mut self, points: &[Point]) {
        let path: Vec<Point> = points.iter().chain(points.first()).copied().collect();
        self.mesh.stroke(&path, self.line, Ends::Open);
    }

    pub fn fill_triangle(&mut self, corners: [Point; 3]) {
        self.mesh.triangle(corners, self.fill);
    }

    pub fn fill_rect(&mut self, rect: Rect) {
        let (right, bottom) = (rect.right(), rect.bottom());
        let corners = [
            Point::new(rect.x, rect.y),
            Point::new(rect.x, bottom),
            Point::new(right, bottom),
            Point::new(right, rect.y),
        ];
        self.mesh.quad(corners, self.fill);
    }

    pub fn stroke_rect(&mut self, rect: Rect) {
        let half = self.line.width / 2.0;
        let (right, bottom) = (rect.right(), rect.bottom());
        self.line_between((rect.x, rect.y), (rect.x, bottom));
        self.line_between((right, rect.y), (right, bottom));
        self.line_between((rect.x - half, rect.y), (right + half, rect.y));
        self.line_between((rect.x - half, bottom), (right + half, bottom));
    }

    pub fn fill_circle(&mut self, centre: impl Into<Point>, radius: f64) {
        let path = circle(centre.into(), radius);
        self.mesh.fill(&path, self.fill);
    }

    pub fn stroke_circle(&mut self, centre: impl Into<Point>, radius: f64) {
        let path = circle(centre.into(), radius);
        self.mesh.stroke(&path, self.line, Ends::Open);
    }

    pub fn fill_ellipse(&mut self, centre: impl Into<Point>, size: Size) {
        let path = ellipse(centre.into(), size);
        self.mesh.fill(&path, self.fill);
    }

    pub fn stroke_ellipse(&mut self, centre: impl Into<Point>, size: Size) {
        let path = ellipse(centre.into(), size);
        self.mesh.stroke(&path, self.line, Ends::Open);
    }

    pub fn fill_rounded_rect(&mut self, rect: Rect, radius: f64) {
        let path: Vec<Point> = rounded_corners(rect, radius)
            .into_iter()
            .flat_map(arc_points)
            .collect();
        self.mesh.fill(&path, self.fill);
    }

    pub fn stroke_rounded_rect(&mut self, rect: Rect, radius: f64) {
        let radius = radius.min(rect.width.min(rect.height) / 2.0);
        let corners = rounded_corners(rect, radius);
        let starts = corners.iter().skip(1).chain(corners.first());
        for (corner, next) in corners.iter().zip(starts) {
            let path: Vec<Point> = arc_points(*corner)
                .into_iter()
                .chain(arc_points(*next).first().copied())
                .collect();
            self.mesh.stroke(&path, self.line, Ends::Open);
        }
    }
}

fn circle(centre: Point, radius: f64) -> Vec<Point> {
    arc_points(Arc {
        centre,
        radius,
        from: 0.0,
        to: TAU,
    })
}

fn ellipse(centre: Point, size: Size) -> Vec<Point> {
    ellipse_points(size, ELLIPSE_POINTS)
        .map(|at| Point::new(centre.x + at.x, centre.y + at.y))
        .collect()
}
