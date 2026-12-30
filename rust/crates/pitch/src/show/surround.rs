use alloc::vec::Vec;

use crate::stage::{Point, Size};

#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct ScreenRect {
    pub left: f64,
    pub top: f64,
    pub right: f64,
    pub bottom: f64,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Panels {
    Shown,
    Reserved,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Loupe {
    pub corner: Point,
    pub size: f64,
}

pub trait Surround {
    fn panels(&self, board: Size, panels: Panels) -> Option<Vec<ScreenRect>>;

    fn buzz(&self, ms: u32);

    fn frame_loupe(&self, loupe: Option<Loupe>);
}

impl ScreenRect {
    #[must_use]
    pub const fn width(&self) -> f64 {
        self.right - self.left
    }

    #[must_use]
    pub const fn height(&self) -> f64 {
        self.bottom - self.top
    }

    #[must_use]
    pub const fn middle(&self) -> Point {
        Point::new(
            f64::midpoint(self.left, self.right),
            f64::midpoint(self.top, self.bottom),
        )
    }

    #[must_use]
    pub const fn room(&self) -> f64 {
        self.width().max(0.0) * self.height().max(0.0)
    }

    #[must_use]
    pub const fn holds(&self, at: Point) -> bool {
        at.x >= self.left && at.x <= self.right && at.y >= self.top && at.y <= self.bottom
    }

    #[must_use]
    pub const fn overlaps(&self, other: &Self) -> bool {
        self.left < other.right
            && self.right > other.left
            && self.top < other.bottom
            && self.bottom > other.top
    }

    #[must_use]
    pub const fn grown(&self, by: f64) -> Self {
        Self {
            left: self.left - by,
            top: self.top - by,
            right: self.right + by,
            bottom: self.bottom + by,
        }
    }
}
