#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub struct Square {
    pub x: i8,
    pub y: i8,
}

impl Square {
    #[must_use]
    pub const fn new(x: i8, y: i8) -> Self {
        Self { x, y }
    }

    #[must_use]
    pub fn of(x: i32, y: i32) -> Self {
        Self {
            x: narrow(x),
            y: narrow(y),
        }
    }

    #[must_use]
    pub fn column(self) -> i32 {
        i32::from(self.x)
    }

    #[must_use]
    pub fn row(self) -> i32 {
        i32::from(self.y)
    }

    #[must_use]
    pub const fn plus(self, step: Self) -> Self {
        Self {
            x: self.x.saturating_add(step.x),
            y: self.y.saturating_add(step.y),
        }
    }

    #[must_use]
    pub const fn minus(self, other: Self) -> Self {
        Self {
            x: self.x.saturating_sub(other.x),
            y: self.y.saturating_sub(other.y),
        }
    }

    #[must_use]
    pub const fn direction(self) -> Self {
        Self {
            x: self.x.signum(),
            y: self.y.signum(),
        }
    }

    #[must_use]
    pub fn distance(self, other: Self) -> i32 {
        i32::from(self.x.abs_diff(other.x).max(self.y.abs_diff(other.y)))
    }

    #[must_use]
    pub fn is_beside(self, other: Self) -> bool {
        self.distance(other) == 1
    }

    pub fn around(self) -> impl Iterator<Item = Self> {
        (-1..=1).flat_map(move |x| {
            (-1..=1)
                .filter(move |&y| (x, y) != (0, 0))
                .map(move |y| self.plus(Self { x, y }))
        })
    }
}

fn narrow(value: i32) -> i8 {
    i8::try_from(value).unwrap_or(if value < 0 { i8::MIN } else { i8::MAX })
}
