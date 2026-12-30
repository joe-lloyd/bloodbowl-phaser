use alloc::vec::Vec;

use domain::variants::Layout;

use crate::iso::grid_point_to_pixel;
use crate::{figures::Facing, stage::Point};

const STADIUM_COLS: f64 = 20.0;
const DEPTHS: [f64; 3] = [1.5, 2.5, 3.5];
const BENCH_GAP: f64 = 1.0;
const BENCH_BOX: u8 = 10;

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub enum BenchBox {
    Reserves,
    Ko,
    Injured,
    SentOff,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Sideline {
    Terrace,
    Bare,
}

#[derive(Clone, Debug)]
pub struct Bench {
    pub squares: Vec<(BenchBox, Point)>,
    pub facing: Facing,
    pub gate_x: Option<f64>,
    pub sideline: Sideline,
}

#[derive(Clone, Copy)]
struct Strip {
    start: Point,
    along: Point,
    depth: Point,
    boxes: &'static [(BenchBox, u8)],
}

const fn columns_of(place: BenchBox) -> (f64, u8) {
    match place {
        BenchBox::SentOff => (-0.5, 1),
        BenchBox::Injured => (0.5, 3),
        BenchBox::Ko => (3.5, 3),
        BenchBox::Reserves => (6.5, 4),
    }
}

const BOXES: [BenchBox; 4] = [
    BenchBox::Reserves,
    BenchBox::Ko,
    BenchBox::Injured,
    BenchBox::SentOff,
];

const RESERVES: &[(BenchBox, u8)] = &[(BenchBox::Reserves, 4)];
const TREATED: &[(BenchBox, u8)] = &[
    (BenchBox::Ko, BENCH_BOX),
    (BenchBox::Injured, BENCH_BOX),
    (BenchBox::SentOff, 6),
];

impl Bench {
    pub fn seats(&self, place: BenchBox) -> impl Iterator<Item = Point> {
        let same = self
            .squares
            .iter()
            .filter(move |(known, _)| *known == place);
        same.map(|(_, square)| *square)
    }

    #[must_use]
    pub fn bounds(&self) -> Vec<Point> {
        let points = self.squares.iter();
        points
            .map(|(_, square)| grid_point_to_pixel(square.x, square.y))
            .collect()
    }
}

fn side(place: impl Fn(f64) -> f64, rows: [f64; 3]) -> Vec<(BenchBox, Point)> {
    let mut squares = Vec::new();
    for name in BOXES {
        let (first, count) = columns_of(name);
        let mut columns: Vec<f64> = (0..count)
            .map(|step| place(first + f64::from(step)))
            .collect();
        columns.sort_by(f64::total_cmp);
        for row in rows {
            squares.extend(columns.iter().map(|x| (name, Point::new(*x, row))));
        }
    }
    squares
}

fn gate_of(squares: &[(BenchBox, Point)]) -> f64 {
    let reserves = squares
        .iter()
        .filter(|(name, _)| *name == BenchBox::Reserves)
        .map(|(_, square)| square.x);
    let (low, high) = reserves.fold((f64::INFINITY, f64::NEG_INFINITY), |(low, high), x| {
        (low.min(x), high.max(x))
    });
    f64::midpoint(low, high)
}

fn pair_of_benches(layout: &Layout) -> Vec<Bench> {
    let (cols, rows) = (f64::from(layout.cols), f64::from(layout.rows));
    let shift = (cols - STADIUM_COLS) / 2.0;
    let home = side(|x| x + shift, DEPTHS.map(|depth| -depth));
    let away = side(|x| cols - (x + shift), DEPTHS.map(|depth| rows + depth));
    [(home, Facing::S), (away, Facing::N)]
        .into_iter()
        .map(|(squares, facing)| Bench {
            gate_x: layout.has_walled_sidelines.then(|| gate_of(&squares)),
            squares,
            facing,
            sideline: Sideline::Terrace,
        })
        .collect()
}

impl Strip {
    fn turned(self, size: f64) -> Self {
        let turn = |step: Point| Point::new(-step.y, step.x);
        Self {
            start: Point::new(size - self.start.y, self.start.x),
            along: turn(self.along),
            depth: turn(self.depth),
            boxes: self.boxes,
        }
    }

    fn point(&self, across: f64, down: f64) -> Point {
        let Self {
            start,
            along,
            depth,
            ..
        } = self;
        Point::new(
            start.x + along.x * across + depth.x * down,
            start.y + along.y * across + depth.y * down,
        )
    }

    fn squares(&self, wanted: BenchBox) -> Vec<Point> {
        let mut first = 0.0;
        let mut squares = Vec::new();
        for (name, length) in self.boxes {
            if *name == wanted {
                for row in [0.5, 1.5, 2.5] {
                    let columns = (0..*length).map(|step| first + f64::from(step) + 0.5);
                    squares.extend(columns.map(|across| self.point(across, row)));
                }
            }
            first += f64::from(*length);
        }
        squares
    }
}

fn arena_benches(layout: &Layout) -> Vec<Bench> {
    let Some(frame) = layout.frames.first() else {
        return Vec::new();
    };
    let (offset, width) = (f64::from(frame.arm.offset), f64::from(frame.arm.width));
    let size = f64::from(layout.cols);
    let mut strips = [
        Strip {
            start: Point::new(offset + width + BENCH_GAP, offset - BENCH_GAP),
            along: Point::new(0.0, -1.0),
            depth: Point::new(1.0, 0.0),
            boxes: RESERVES,
        },
        Strip {
            start: Point::new(size + BENCH_GAP + 3.0, -BENCH_GAP),
            along: Point::new(-1.0, 0.0),
            depth: Point::new(0.0, -1.0),
            boxes: TREATED,
        },
    ];
    let mut benches = Vec::new();
    for facing in [Facing::W, Facing::N, Facing::E, Facing::S] {
        let squares = BOXES.into_iter().flat_map(|name| {
            let seats = strips.iter().flat_map(move |strip| strip.squares(name));
            seats.map(move |square| (name, square)).collect::<Vec<_>>()
        });
        benches.push(Bench {
            squares: squares.collect(),
            facing,
            gate_x: None,
            sideline: Sideline::Bare,
        });
        strips = strips.map(|strip| strip.turned(size));
    }
    benches
}

#[must_use]
pub(super) fn benches_of(layout: &Layout) -> Vec<Bench> {
    if layout.frames.len() == 4 {
        arena_benches(layout)
    } else {
        pair_of_benches(layout)
    }
}
