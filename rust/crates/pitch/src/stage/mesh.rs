use alloc::vec::Vec;

use super::{
    colour::{Paint, Stroke},
    geometry::Point,
    triangles::triangles,
};
use crate::maths::{hypot, narrow};

const WIDTH_WITHOUT_JOINS: f64 = 2.0;

#[derive(Clone, Copy, PartialEq, Eq)]
pub(super) enum Ends {
    Open,
    Joined,
}

pub(super) struct Run {
    pub(super) paint: Paint,
    pub(super) count: usize,
}

struct Edge {
    start: [Point; 2],
    end: [Point; 2],
}

#[derive(Default)]
pub(super) struct Mesh {
    points: Vec<[f32; 2]>,
    runs: Vec<Run>,
}

fn edge(from: Point, to: Point, width: f64) -> Option<Edge> {
    let length = hypot(to.x - from.x, to.y - from.y);
    if length <= 0.0 {
        return None;
    }
    let half = width / 2.0;
    let across = Point::new(
        half * (to.y - from.y) / length,
        half * (from.x - to.x) / length,
    );
    let beside = |at: Point, side: f64| Point::new(at.x + across.x * side, at.y + across.y * side);
    Some(Edge {
        start: [beside(from, 1.0), beside(from, -1.0)],
        end: [beside(to, -1.0), beside(to, 1.0)],
    })
}

impl Mesh {
    pub(super) fn clear(&mut self) {
        self.points.clear();
        self.runs.clear();
    }

    pub(super) fn points(&self) -> &[[f32; 2]] {
        &self.points
    }

    pub(super) fn runs(&self) -> &[Run] {
        &self.runs
    }

    pub(super) fn triangle(&mut self, corners: [Point; 3], paint: Paint) {
        self.points
            .extend(corners.map(|corner| [narrow(corner.x), narrow(corner.y)]));
        match self.runs.last_mut() {
            Some(run) if run.paint == paint => run.count += 3,
            Some(_) | None => self.runs.push(Run { paint, count: 3 }),
        }
    }

    pub(super) fn quad(&mut self, corners: [Point; 4], paint: Paint) {
        let [one, two, three, four] = corners;
        self.triangle([one, two, three], paint);
        self.triangle([one, three, four], paint);
    }

    pub(super) fn fill(&mut self, path: &[Point], paint: Paint) {
        for triangle in triangles(path) {
            self.triangle(triangle, paint);
        }
    }

    pub(super) fn stroke(&mut self, path: &[Point], line: Stroke, ends: Ends) {
        let mut edges = path
            .iter()
            .zip(path.iter().skip(1))
            .filter_map(|(from, to)| edge(*from, *to, line.width));
        let Some(first) = edges.next() else {
            return;
        };
        let mut last = self.line(&first, line);
        for next in edges {
            let end = self.line(&next, line);
            self.join(next.start, last, line);
            last = end;
        }
        if ends == Ends::Joined {
            self.join(last, first.start, line);
        }
    }

    fn line(&mut self, edge: &Edge, line: Stroke) -> [Point; 2] {
        let ([one, two], [three, four]) = (edge.start, edge.end);
        self.quad([one, two, three, four], line.paint);
        edge.end
    }

    fn join(&mut self, from: [Point; 2], to: [Point; 2], line: Stroke) {
        let ([one, two], [three, four]) = (from, to);
        if line.width > WIDTH_WITHOUT_JOINS {
            self.quad([one, two, three, four], line.paint);
        }
    }
}
