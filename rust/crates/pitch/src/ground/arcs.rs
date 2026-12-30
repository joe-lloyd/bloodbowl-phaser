use alloc::vec::Vec;

use domain::square::Square;

use crate::iso::grid_to_pixel;
use crate::{
    maths::{hypot, lerp},
    show::Show,
    stage::{Node, Pen, Point, Prop, Repeat, Tween},
};

const DASH: f64 = 14.0;
const GAP: f64 = 10.0;
const TAKEOFF_LIFT: f64 = 6.0;
const ARC_HEIGHT: f64 = 34.0;
const MARCH_START: f64 = 0.3;
const MARCH_PERIOD_MS: f64 = 700.0;
const DIVISIONS: u32 = 100;
const CASING: u32 = 0x000b_0b0b;
const MARCH: Dashes = Dashes {
    color: 0x00ff_ffff,
    width: 5.0,
    alpha: 1.0,
};

#[derive(Clone, Copy)]
pub(super) struct Dashes {
    pub(super) color: u32,
    pub(super) width: f64,
    pub(super) alpha: f64,
}

#[derive(Clone, Copy)]
struct Sweep {
    from: f64,
    phase: f64,
}

pub(super) struct JumpArc {
    bend: [Point; 3],
    lengths: Vec<f64>,
}

const fn bezier([from, bend, to]: [Point; 3], share: f64) -> Point {
    let left = 1.0 - share;
    let (first, middle, last) = (left * left, 2.0 * left * share, share * share);
    Point::new(
        first * from.x + middle * bend.x + last * to.x,
        first * from.y + middle * bend.y + last * to.y,
    )
}

impl JumpArc {
    pub(super) fn new(from: Square, to: Square) -> Self {
        let (from, to) = (grid_to_pixel(from), grid_to_pixel(to));
        let from = Point::new(from.x, from.y - TAKEOFF_LIFT);
        let top = Point::new(
            f64::midpoint(from.x, to.x),
            f64::midpoint(from.y, to.y) - 2.0 * ARC_HEIGHT,
        );
        let bend = [from, top, to];
        let mut lengths = Vec::from([0.0]);
        let (mut last, mut sum) = (from, 0.0);
        for index in 1..=DIVISIONS {
            let at = bezier(bend, f64::from(index) / f64::from(DIVISIONS));
            sum += hypot(at.x - last.x, at.y - last.y);
            lengths.push(sum);
            last = at;
        }
        Self { bend, lengths }
    }

    fn length(&self) -> f64 {
        self.lengths.last().copied().unwrap_or_default()
    }

    fn point_at(&self, length: f64) -> Point {
        let after = self.lengths.partition_point(|known| *known < length).max(1);
        let known = |index: usize| self.lengths.get(index).copied();
        let share = known(after - 1)
            .zip(known(after))
            .map_or(1.0, |(low, high)| {
                let index = u32::try_from(after - 1).map_or(0.0, f64::from);
                (index + (length - low) / (high - low)) / f64::from(DIVISIONS)
            });
        bezier(self.bend, share)
    }

    fn stroke_dashes(&self, pen: &mut Pen, sweep: Sweep) {
        let length = self.length();
        let first = sweep.from * length;
        let mut start = first + sweep.phase - (DASH + GAP);
        while start < length {
            let (from, to) = (start.max(first), (start + DASH).min(length));
            if to > from {
                pen.line_between(self.point_at(from), self.point_at(to));
            }
            start += DASH + GAP;
        }
    }

    fn stroke_part(&self, pen: &mut Pen, (dashes, sweep): (Dashes, Sweep)) {
        pen.line_style(dashes.width + 3.0, CASING, dashes.alpha * 0.55);
        self.stroke_dashes(pen, sweep);
        pen.line_style(dashes.width, dashes.color, dashes.alpha);
        self.stroke_dashes(pen, sweep);
    }

    pub(super) fn stroke(&self, pen: &mut Pen, dashes: Dashes) {
        let whole = Sweep {
            from: 0.0,
            phase: 0.0,
        };
        self.stroke_part(pen, (dashes, whole));
    }

    pub(super) fn march(self, show: &Show, graphics: Node) {
        let stage = show.stage().clone();
        let draw = move |phase: f64| {
            stage.draw(graphics, |pen| {
                pen.clear();
                let sweep = Sweep {
                    from: MARCH_START,
                    phase,
                };
                self.stroke_part(pen, (MARCH, sweep));
            });
        };
        draw(0.0);
        if show.device().has_reduced_motion {
            return;
        }
        let march = Tween::of(graphics)
            .from_to(Prop::FillAlpha, 0.0, DASH + GAP)
            .duration(MARCH_PERIOD_MS);
        show.stage()
            .tween(march.repeat(Repeat::Forever).on_update(draw));
    }
}

pub(super) fn toward(from: Point, to: Point) -> Point {
    let length = hypot(to.x - from.x, to.y - from.y);
    if length > 0.0 {
        Point::new((to.x - from.x) / length, (to.y - from.y) / length)
    } else {
        Point::new(1.0, 0.0)
    }
}

pub(super) fn between(from: Point, to: Point, share: f64) -> Point {
    Point::new(lerp(from.x, to.x, share), lerp(from.y, to.y, share))
}
