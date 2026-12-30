use alloc::vec::Vec;
use core::f64::consts::PI;

use crate::{
    maths::{cos, floor, lerp, sin},
    stage::{Paint, Pen, Point, Rect, Size},
};

pub(super) const MIDDLE: f64 = 32.0;

const BENDS: u8 = 8;
const ACROSS: u8 = 24;
const DOWN: u8 = 10;
const POLE: u32 = 0x0049_302a;
const POLE_LIGHT: u32 = 0x00ff_cf75;
const SEAM: Paint = Paint::new(0x0022_1627, 96.0 / 255.0);
const TIP: u32 = 0x0054_352a;
const SHINE_FROM: Point = Point::new(22.0, 6.0);
const SHINE_TO: Point = Point::new(40.0, 43.0);
const CLEAR_AT: f64 = 0.45;

type Cubic = [(f64, f64); 4];

const TOP: Cubic = [(2.0, 29.0), (2.0, -2.0), (62.0, -2.0), (62.0, 29.0)];
const BOTTOM: Cubic = [(2.0, 29.0), (10.0, 43.0), (54.0, 43.0), (62.0, 29.0)];

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(super) enum Shelter {
    Rain,
    Snow,
    Sun,
}

impl Shelter {
    pub(super) fn read(word: &str) -> Option<Self> {
        match word {
            "rain" => Some(Self::Rain),
            "snow" => Some(Self::Snow),
            "sun" => Some(Self::Sun),
            _ => None,
        }
    }

    const fn colours(self) -> [u32; 2] {
        match self {
            Self::Rain => [0x001e_5277, 0x0053_a7b3],
            Self::Snow => [0x00c2_e0ed, 0x00f7_ffff],
            Self::Sun => [0x00c7_4b28, 0x00ff_e4a0],
        }
    }
}

fn share(step: u8, steps: u8) -> f64 {
    f64::from(step) / f64::from(steps)
}

fn rim(index: u8) -> Point {
    let angle = f64::from(index) * PI / 5.0;
    Point::new(MIDDLE + cos(angle) * 30.0, 29.0 + sin(angle) * 13.0)
}

fn curve(path: &mut Vec<Point>, bend: Point, to: Point) {
    let Some(from) = path.last().copied() else {
        return;
    };
    for step in 1..=BENDS {
        let way = share(step, BENDS);
        let mix = |from: f64, bend: f64, to: f64| {
            lerp(lerp(from, bend, way), lerp(bend, to, way), way)
        };
        path.push(Point::new(
            mix(from.x, bend.x, to.x),
            mix(from.y, bend.y, to.y),
        ));
    }
}

fn cubic(points: Cubic, way: f64) -> Point {
    let left = 1.0 - way;
    let weights = [
        left * left * left,
        3.0 * left * left * way,
        3.0 * left * way * way,
        way * way * way,
    ];
    let mut at = Point::default();
    for ((x, y), weight) in points.into_iter().zip(weights) {
        at.x += x * weight;
        at.y += y * weight;
    }
    at
}

fn shade_at(at: Point) -> Paint {
    let (dx, dy) = (SHINE_TO.x - SHINE_FROM.x, SHINE_TO.y - SHINE_FROM.y);
    let along = (at.x - SHINE_FROM.x) * dx + (at.y - SHINE_FROM.y) * dy;
    let way = (along / (dx * dx + dy * dy)).clamp(0.0, 1.0);
    if way < CLEAR_AT {
        return Paint::new(0x00ff_ffdd, lerp(112.0 / 255.0, 0.0, way / CLEAR_AT));
    }
    let way = (way - CLEAR_AT) / (1.0 - CLEAR_AT);
    let channel = |from: f64, to: f64| crate::maths::whole(floor(lerp(from, to, way) + 0.5));
    let parts = [
        channel(255.0, 16.0),
        channel(255.0, 20.0),
        channel(255.0, 44.0),
    ];
    let color = parts.into_iter().fold(0, |color, part| {
        (color << 8) | u32::try_from(part).unwrap_or(0)
    });
    Paint::new(color, lerp(0.0, 148.0 / 255.0, way))
}

fn fill(pen: &mut Pen, color: u32, (x, y, width, height): (f64, f64, f64, f64)) {
    pen.fill_style(color, 1.0);
    pen.fill_rect(Rect::new(Point::new(x, y), Size::new(width, height)));
}

fn shade_canopy(pen: &mut Pen) {
    let at = |column: u8, row: u8| {
        let (across, down) = (share(column, ACROSS), share(row, DOWN));
        let (top, bottom) = (cubic(TOP, across), cubic(BOTTOM, across));
        Point::new(lerp(top.x, bottom.x, down), lerp(top.y, bottom.y, down))
    };
    for column in 0..ACROSS {
        for row in 0..DOWN {
            let (one, other) = (at(column, row), at(column + 1, row + 1));
            let middle = Point::new(
                f64::midpoint(one.x, other.x),
                f64::midpoint(one.y, other.y),
            );
            let paint = shade_at(middle);
            pen.fill_style(paint.color, paint.alpha);
            pen.fill_points(&[one, at(column + 1, row), other, at(column, row + 1)]);
        }
    }
}

pub(super) fn draw_shelter(pen: &mut Pen, kind: Shelter) {
    fill(pen, POLE, (30.0, 30.0, 4.0, 30.0));
    fill(pen, POLE_LIGHT, (30.0, 30.0, 1.0, 30.0));
    let [odd, even] = kind.colours();
    let tip = Point::new(MIDDLE, 6.0);
    for index in 5..15 {
        let (from, to) = (rim(index), rim(index + 1));
        let mut panel = Vec::from([tip]);
        curve(&mut panel, Point::new(from.x, 10.0), from);
        let dip = Point::new(
            f64::midpoint(from.x, to.x),
            f64::midpoint(from.y, to.y) - 5.0,
        );
        curve(&mut panel, dip, to);
        curve(&mut panel, Point::new(to.x, 10.0), tip);
        pen.fill_style(if index % 2 == 1 { odd } else { even }, 1.0);
        pen.fill_points(&panel);
        pen.line_style(1.0, SEAM.color, SEAM.alpha);
        pen.stroke_points(&panel);
    }
    shade_canopy(pen);
    fill(pen, TIP, (30.0, 2.0, 4.0, 6.0));
}
