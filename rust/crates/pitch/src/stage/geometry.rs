use crate::maths::{cos, narrow, sin};

#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Point {
    pub x: f64,
    pub y: f64,
}

impl Point {
    #[must_use]
    pub const fn new(x: f64, y: f64) -> Self {
        Self { x, y }
    }
}

impl From<(f64, f64)> for Point {
    fn from((x, y): (f64, f64)) -> Self {
        Self { x, y }
    }
}

#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Size {
    pub width: f64,
    pub height: f64,
}

impl Size {
    #[must_use]
    pub const fn new(width: f64, height: f64) -> Self {
        Self { width, height }
    }
}

#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Rect {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}

impl Rect {
    #[must_use]
    pub const fn new(corner: Point, size: Size) -> Self {
        Self {
            x: corner.x,
            y: corner.y,
            width: size.width,
            height: size.height,
        }
    }

    #[must_use]
    pub const fn right(&self) -> f64 {
        self.x + self.width
    }

    #[must_use]
    pub const fn bottom(&self) -> f64 {
        self.y + self.height
    }

    pub(super) fn contains(&self, at: Point) -> bool {
        at.x >= self.x && at.x <= self.right() && at.y >= self.y && at.y <= self.bottom()
    }
}

#[derive(Clone, Copy, Debug)]
pub(super) struct Matrix {
    a: f64,
    b: f64,
    c: f64,
    d: f64,
    e: f64,
    f: f64,
}

pub(super) struct Place {
    pub(super) at: Point,
    pub(super) rotation: f64,
    pub(super) scale: Point,
}

impl Matrix {
    pub(super) const IDENTITY: Self = Self {
        a: 1.0,
        b: 0.0,
        c: 0.0,
        d: 1.0,
        e: 0.0,
        f: 0.0,
    };

    pub(super) fn placed(place: &Place) -> Self {
        let Place {
            at,
            rotation,
            scale,
        } = place;
        let (sine, cosine) = (sin(*rotation), cos(*rotation));
        Self {
            a: cosine * scale.x,
            b: sine * scale.x,
            c: -sine * scale.y,
            d: cosine * scale.y,
            e: at.x,
            f: at.y,
        }
    }

    pub(super) const fn moved(offset: Point) -> Self {
        Self {
            e: offset.x,
            f: offset.y,
            ..Self::IDENTITY
        }
    }

    pub(super) const fn times(&self, inner: &Self) -> Self {
        let Point { x, y } = self.apply(Point::new(inner.e, inner.f));
        Self {
            a: inner.a * self.a + inner.b * self.c,
            b: inner.a * self.b + inner.b * self.d,
            c: inner.c * self.a + inner.d * self.c,
            d: inner.c * self.b + inner.d * self.d,
            e: x,
            f: y,
        }
    }

    pub(super) const fn apply(&self, at: Point) -> Point {
        Point {
            x: at.x * self.a + at.y * self.c + self.e,
            y: at.x * self.b + at.y * self.d + self.f,
        }
    }

    pub(super) const fn undo(&self, at: Point) -> Point {
        let share = 1.0 / (self.a * self.d - self.b * self.c);
        let (x, y) = (at.x - self.e, at.y - self.f);
        Point {
            x: (self.d * x - self.c * y) * share,
            y: (self.a * y - self.b * x) * share,
        }
    }

    pub(super) fn narrowed(&self) -> impl Fn([f32; 2]) -> [f32; 2] + use<> {
        let across = [narrow(self.a), narrow(self.b)];
        let down = [narrow(self.c), narrow(self.d)];
        let start = [narrow(self.e), narrow(self.f)];
        move |[x, y]| {
            let ([across_x, across_y], [down_x, down_y]) = (across, down);
            let [start_x, start_y] = start;
            [
                x * across_x + y * down_x + start_x,
                x * across_y + y * down_y + start_y,
            ]
        }
    }
}
