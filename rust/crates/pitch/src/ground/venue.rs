use alloc::{format, string::String, vec::Vec};

use domain::{game::Match, state::words::Venue, variants::Layout};

use super::benches::{Bench, benches_of};
use crate::{
    iso::grid_point_to_pixel,
    maths::floor,
    show::Company,
    stage::{Point, Rect, Size},
};

const GROUNDS: [&str; 6] = ["fair", "forge", "crypt", "keep", "bloom", "spire"];
const INDOORS: [&str; 4] = ["forge", "spire", "gutter-sewer", "deathbowl"];
const NIGHTS: [&str; 2] = ["street", "crypt"];
const HASH_START: u32 = 2_166_136_261;
const HASH_STEP: u32 = 16_777_619;
const NUMBERS: f64 = 4_294_967_296.0;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(super) enum Lighting {
    Day,
    Night,
    Indoor,
}

pub(super) struct VenueArt {
    pub(super) name: &'static str,
    pub(super) lighting: Lighting,
    pub(super) folder: String,
    pub(super) plain_folder: String,
    pub(super) picture: Rect,
    pub(super) origin: Point,
    pub(super) benches: Vec<Bench>,
}

struct Shape {
    size: Size,
    origin: Point,
}

const fn shape(width: f64, height: f64, (x, y): (f64, f64)) -> Shape {
    Shape {
        size: Size::new(width, height),
        origin: Point::new(x, y),
    }
}

const fn shape_of(venue: Venue) -> Shape {
    match venue {
        Venue::Stadium => shape(3171.0, 2226.0, (1351.145, 1115.12)),
        Venue::Street => shape(2955.0, 1841.0, (965.648, 695.465)),
        Venue::Beach => shape(3047.0, 1552.0, (1064.832, 505.404)),
        Venue::GutterStreet => shape(3351.0, 2058.0, (1361.638, 714.397)),
        Venue::GutterSewer => shape(3267.0, 1873.0, (1361.441, 484.271)),
        Venue::Deathbowl => shape(3726.0, 2212.0, (1863.0, 824.719)),
    }
}

impl Lighting {
    #[must_use]
    pub(super) const fn word(self) -> &'static str {
        match self {
            Self::Day => "day",
            Self::Night => "night",
            Self::Indoor => "indoor",
        }
    }
}

fn first_random(seed: &str) -> f64 {
    let hash = seed.bytes().fold(HASH_START, |hash, byte| {
        (hash ^ u32::from(byte)).wrapping_mul(HASH_STEP)
    });
    let mut state = hash.max(1);
    state ^= state << 13;
    state ^= state >> 17;
    state ^= state << 5;
    f64::from(state) / NUMBERS
}

fn ground_for(seed: i64) -> &'static str {
    let share = first_random(&format!("stadium-{seed}")) * 6.0;
    let reached = (1..=5).filter(|step| share >= f64::from(*step)).count();
    GROUNDS.get(reached).copied().unwrap_or("fair")
}

fn original_lighting(name: &str) -> Lighting {
    if INDOORS.contains(&name) {
        Lighting::Indoor
    } else if NIGHTS.contains(&name) {
        Lighting::Night
    } else {
        Lighting::Day
    }
}

fn lighting_for(seed: i64, original: Lighting) -> Lighting {
    if original == Lighting::Indoor {
        original
    } else if first_random(&format!("lighting-{seed}")) < 0.5 {
        Lighting::Day
    } else {
        Lighting::Night
    }
}

impl VenueArt {
    #[must_use]
    pub(super) fn of(game: &Match, company: Company) -> Self {
        let (venue, seed) = (game.format.venue, game.dice.initial());
        let name = match (venue, company) {
            (Venue::Stadium, Company::Practice) => "fair",
            (Venue::Stadium, _) => ground_for(seed),
            _ => venue.word(),
        };
        let root = match venue {
            Venue::Stadium => format!("/stadium/grounds/{name}"),
            Venue::Street
            | Venue::Beach
            | Venue::GutterStreet
            | Venue::GutterSewer
            | Venue::Deathbowl => format!("/venues/{name}"),
        };
        let original = original_lighting(name);
        let lighting = if company == Company::Practice {
            original
        } else {
            lighting_for(seed, original)
        };
        let Shape { size, origin } = shape_of(venue);
        let corner = Point::new(-nearest(origin.x), -nearest(origin.y));
        Self {
            name,
            lighting,
            folder: if lighting == original {
                root
            } else {
                format!("{root}/{}", lighting.word())
            },
            plain_folder: if venue == Venue::Stadium {
                String::from("/stadium/grounds/fair")
            } else {
                format!("/venues/{name}")
            },
            picture: Rect::new(corner, size),
            origin,
            benches: benches_of(game.format.layout),
        }
    }

    pub(super) fn pitch_corners(layout: &Layout) -> [Point; 4] {
        let (cols, rows) = (f64::from(layout.cols), f64::from(layout.rows));
        [(0.0, 0.0), (cols, 0.0), (cols, rows), (0.0, rows)].map(|(x, y)| grid_point_to_pixel(x, y))
    }
}

fn nearest(value: f64) -> f64 {
    floor(value + 0.5)
}
