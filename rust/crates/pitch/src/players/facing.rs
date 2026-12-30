use crate::{ground::iso::grid_point_to_pixel, stage::Point};

const ALONG: Point = grid_point_to_pixel(1.0, 0.0);
const NOWHERE: f64 = 1e-6;
const SLANT: f64 = 0.38;

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub enum Facing {
    S,
    Se,
    E,
    Ne,
    N,
    Nw,
    W,
    Sw,
}

impl Facing {
    pub const ALL: [Self; 8] = [
        Self::S,
        Self::Se,
        Self::E,
        Self::Ne,
        Self::N,
        Self::Nw,
        Self::W,
        Self::Sw,
    ];

    #[must_use]
    pub const fn word(self) -> &'static str {
        match self {
            Self::S => "s",
            Self::Se => "se",
            Self::E => "e",
            Self::Ne => "ne",
            Self::N => "n",
            Self::Nw => "nw",
            Self::W => "w",
            Self::Sw => "sw",
        }
    }

    #[must_use]
    pub fn from_word(word: &str) -> Option<Self> {
        Self::ALL.into_iter().find(|facing| facing.word() == word)
    }
}

fn leaning(value: f64, other: f64) -> i8 {
    if value.abs() < SLANT * other.abs() {
        0
    } else if value > 0.0 {
        1
    } else if value < 0.0 {
        -1
    } else {
        0
    }
}

#[must_use]
pub fn facing_for_step(from: Point, to: Point) -> Option<Facing> {
    let along = (to.x - from.x) / ALONG.x;
    let down = (to.y - from.y) / ALONG.y;
    let (across, up) = (f64::midpoint(along, down), (down - along) / 2.0);
    if across.abs() < NOWHERE && up.abs() < NOWHERE {
        return None;
    }
    match (leaning(across, up), leaning(up, across)) {
        (0, 1) => Some(Facing::S),
        (1, 1) => Some(Facing::Se),
        (1, 0) => Some(Facing::E),
        (1, -1) => Some(Facing::Ne),
        (0, -1) => Some(Facing::N),
        (-1, -1) => Some(Facing::Nw),
        (-1, 0) => Some(Facing::W),
        (-1, 1) => Some(Facing::Sw),
        _ => None,
    }
}
