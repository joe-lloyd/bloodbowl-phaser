use alloc::vec::Vec;
use core::f64::consts::FRAC_1_SQRT_2;

use domain::variants::Layout;

use super::venue::VenueArt;
use crate::stage::Point;

const UNIT: f64 = 25.0;
const HEIGHT: f64 = 0.866_025_403_784_438_6;
const METRES: f64 = 2.8;
const FRAMES: u32 = 12;

type Anchor = (f64, f64, f64, f64);

#[derive(Clone, Copy)]
enum BystanderPlacement {
    Street,
    AllSides,
}

impl BystanderPlacement {
    const fn has_far_sides(self) -> bool {
        match self {
            Self::Street => false,
            Self::AllSides => true,
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(super) enum Act {
    Cheer,
    Scarf,
    Fire,
    Water,
}

#[derive(Clone, Copy, Debug)]
pub(super) struct Extra {
    pub(super) act: Act,
    pub(super) at: Point,
    pub(super) scale: f64,
    offset: u32,
}

const FORGE: [Anchor; 23] = [
    (-0.6, 24.0, 20.73, 1.21),
    (2.46, 24.0, 24.21, 1.28),
    (19.4, 24.0, 17.28, 1.21),
    (22.46, 24.0, 21.8, 1.28),
    (39.4, 24.0, 19.41, 1.21),
    (42.46, 24.0, 19.93, 1.28),
    (-16.0, -42.6, 17.26, 1.21),
    (-16.0, -39.54, 20.36, 1.28),
    (-16.0, -22.6, 19.99, 1.21),
    (-16.0, -19.54, 23.16, 1.28),
    (-16.0, -2.6, 20.34, 1.21),
    (-16.0, 0.46, 24.98, 1.28),
    (-17.58, 13.46, 22.51, 1.72),
    (-6.26, 24.78, 22.51, 1.72),
    (61.0, 16.0, 16.91, 2.26),
    (65.0, 17.0, 11.91, 1.63),
    (58.0, 19.0, 19.91, 1.64),
    (-8.0, -47.0, 16.91, 2.26),
    (-9.0, -43.0, 11.91, 1.63),
    (-11.0, -50.0, 19.91, 1.64),
    (-3.44, -31.81, 3.54, 0.9),
    (59.43, 2.52, 3.54, 0.9),
    (8.0, -43.7, 3.54, 0.9),
];

const KEEP: [(f64, f64, f64); 18] = [
    (-4.0, 13.5, 9.84),
    (3.0, 13.5, 7.05),
    (10.0, 13.5, 7.95),
    (17.0, 13.5, 9.03),
    (24.0, 13.5, 7.61),
    (31.0, 13.5, 8.53),
    (38.0, 13.5, 9.66),
    (45.0, 13.5, 8.06),
    (52.0, 13.5, 7.88),
    (59.0, 13.5, 9.73),
    (-5.5, -46.0, 8.55),
    (-5.5, -39.0, 9.45),
    (-5.5, -32.0, 7.5),
    (-5.5, -25.0, 9.13),
    (-5.5, -18.0, 6.96),
    (-5.5, -11.0, 8.85),
    (-5.5, -4.0, 9.53),
    (-5.5, 3.0, 7.87),
];

const OPEN_WATER: [(i32, i32); 30] = [
    (1, 48),
    (4, 53),
    (10, 55),
    (13, 61),
    (19, 63),
    (21, 69),
    (25, 72),
    (16, 51),
    (19, 56),
    (24, 58),
    (27, 63),
    (30, 67),
    (36, 67),
    (22, 46),
    (29, 51),
    (32, 54),
    (38, 59),
    (40, 63),
    (44, 64),
    (32, 40),
    (36, 45),
    (38, 48),
    (41, 34),
    (45, 37),
    (47, 36),
    (12, 31),
    (15, 33),
    (17, 31),
    (11, 38),
    (65, 38),
];
const LAST_WATER: (i32, i32) = (68, 38);

struct Stands {
    origin: Point,
    extras: Vec<Extra>,
}

impl Act {
    const fn row(self) -> u32 {
        match self {
            Self::Cheer => 0,
            Self::Scarf => 1,
            Self::Fire => 2,
            Self::Water => 3,
        }
    }
}

impl Extra {
    pub(super) fn frame(&self, tick: u32) -> u32 {
        let time = tick + self.offset;
        let column = match self.act {
            Act::Fire => time % FRAMES,
            Act::Water => time / 2 % FRAMES,
            Act::Cheer | Act::Scarf => {
                let beat = time % (35 + self.offset % 19);
                if beat < 2 * FRAMES { beat % FRAMES } else { 0 }
            }
        };
        self.act.row() * FRAMES + column
    }

    pub(super) const fn is_fan(&self) -> bool {
        matches!(self.act, Act::Cheer | Act::Scarf)
    }
}

const fn cheer_unless(is_scarf: bool) -> Act {
    if is_scarf { Act::Scarf } else { Act::Cheer }
}

impl Stands {
    fn place(&mut self, act: Act, (x, y, z, scale): Anchor) {
        let project = UNIT * FRAC_1_SQRT_2;
        let count = u32::try_from(self.extras.len()).unwrap_or(0);
        self.extras.push(Extra {
            act,
            at: Point::new(
                self.origin.x + (x + y) * project,
                self.origin.y + (x - y) * project / 2.0 - z * UNIT * HEIGHT,
            ),
            scale,
            offset: count * 17 % 73,
        });
    }

    fn terraces(&mut self) {
        for x in [0, 3, 10, 12, 19, 21, 29, 34, 41, 43, 50, 54, 57] {
            let along = f64::from(x);
            self.place(cheer_unless(x % 3 == 0), (along, 12.63, 2.21, 0.94));
            self.place(Act::Cheer, (along + 0.74, 13.86, 2.74, 0.91));
        }
        for y in [-34, -32, -28, -24, -18, -14, -12, -9, -3, 0, 5, 8] {
            self.place(cheer_unless(y % 3 != 0), (-4.6, f64::from(y), 1.49, 0.92));
        }
        for x in [49.0, 51.0, 56.0, 58.0] {
            self.place(Act::Cheer, (x, 4.7, 0.74, 0.91));
        }
    }

    fn tribunal(&mut self) {
        for step in 0..=8 {
            let along = f64::from(step) * 11.0;
            self.place(Act::Fire, (-12.6 + along, 21.79, 15.58, 1.36));
            self.place(Act::Fire, (-21.79, -74.2 + along, 15.58, 1.36));
        }
        for side in [-1.0, 1.0] {
            let away = side * 4.85;
            self.place(Act::Fire, (-14.19 + away, 14.19 + away, 8.82, 1.52));
        }
        for step in 0..16 {
            let along = -7.0 + f64::from(step) * 5.0;
            self.place(Act::Cheer, (along, 13.2, 1.62, 0.94));
            self.place(Act::Scarf, (-13.2, -along, 1.62, 0.94));
            self.place(Act::Cheer, (-14.9, -along - 2.0, 2.51, 0.88));
        }
    }

    fn bystanders(&mut self, (width, height): (f64, f64), placement: BystanderPlacement) {
        for share in [0.27, 0.74] {
            self.place(Act::Scarf, (-3.34, -height * share, 0.0, 0.94));
            self.place(Act::Cheer, (-3.35, -height * share - 2.1, 0.0, 0.94));
        }
        self.place(Act::Cheer, (width - 4.4, 2.14, 0.0, 1.0));
        self.place(Act::Scarf, (width - 6.0, 2.29, 0.0, 0.9));
        if !placement.has_far_sides() {
            return;
        }
        let far = -height * 0.57;
        self.place(Act::Cheer, (width + 5.86, far, 0.0, 0.92));
        self.place(Act::Scarf, (width + 5.56, far - 2.0, 0.0, 0.9));
        self.place(Act::Cheer, (-4.81, -height - 1.21, 0.0, 0.92));
    }

    fn tide(&mut self) {
        for (x, y) in OPEN_WATER.into_iter().chain([LAST_WATER]) {
            let (along, across) = (f64::from(x), f64::from(y));
            let scale = 1.0 + f64::from(x % 5) * 0.26;
            self.place(Act::Water, (along, across, -1.12, scale));
            if y > 46 {
                self.place(Act::Water, (along + 2.5, across + 0.6, -1.12, 0.83));
            }
        }
    }

    fn gutters(&mut self, is_sewer: bool) {
        for step in 0..15 {
            let along = f64::from(step);
            let (one, other) = (f64::from(step * 7 % 9), f64::from(step * 3 % 8));
            self.place(Act::Water, (19.0 + along * 3.0, -63.0 - one, -1.73, 1.46));
            self.place(Act::Water, (34.0 + along * 2.1, -70.0 - other, -1.73, 1.26));
        }
        if !is_sewer {
            return;
        }
        for x in [19.6, 53.2] {
            for y in [-11.2, -30.8] {
                self.place(Act::Water, (x - 3.2, y + 1.8, -1.56, 0.82));
                self.place(Act::Water, (x + 1.8, y, -1.56, 1.07));
                self.place(Act::Water, (x + 3.2, y - 1.8, -1.56, 0.78));
            }
        }
    }

    fn stadium(&mut self, name: &str) {
        self.terraces();
        match name {
            "forge" => {
                for anchor in FORGE {
                    self.place(Act::Fire, anchor);
                }
            }
            "keep" => {
                for (x, y, z) in KEEP {
                    self.place(Act::Fire, (x, y, z, 0.76));
                }
            }
            "bloom" => {
                for x in [-2.0, 0.0, 2.0, 4.0, 6.0] {
                    self.place(Act::Water, (x, -42.0, 0.14, 0.75));
                }
            }
            _ => {}
        }
    }
}

pub(super) fn crowd_of(art: &VenueArt, layout: &Layout) -> Vec<Extra> {
    let mut stands = Stands {
        origin: Point::new(art.picture.x + art.origin.x, art.picture.y + art.origin.y),
        extras: Vec::new(),
    };
    let size = (
        f64::from(layout.cols) * METRES,
        f64::from(layout.rows) * METRES,
    );
    match art.name {
        "deathbowl" => stands.tribunal(),
        "street" => stands.bystanders(size, BystanderPlacement::Street),
        "beach" => {
            stands.bystanders(size, BystanderPlacement::AllSides);
            stands.tide();
        }
        name @ ("gutter-street" | "gutter-sewer") => {
            stands.bystanders(size, BystanderPlacement::AllSides);
            stands.gutters(name == "gutter-sewer");
        }
        name => stands.stadium(name),
    }
    stands.extras
}

#[derive(Clone, Copy, Debug)]
pub(super) struct ShelterSpot {
    pub(super) at: Point,
    pub(super) scale: f64,
    pub(super) delay: f64,
}

pub(super) fn shelter_spots(extras: &[Extra]) -> Vec<ShelterSpot> {
    let fans: Vec<&Extra> = extras.iter().filter(|extra| extra.is_fan()).collect();
    let seats: &[usize] = if fans.len() > 10 {
        &[2, 8, 17, 24, 27, 33, 39]
    } else {
        &[0, 3, 4, 7]
    };
    let chosen = seats.iter().filter_map(|seat| fans.get(*seat)).zip(0_u32..);
    chosen
        .map(|(fan, index)| ShelterSpot {
            at: Point::new(fan.at.x, fan.at.y - 45.0 * fan.scale),
            scale: fan.scale * if index % 2 == 0 { 1.12 } else { 1.0 },
            delay: 500.0 + f64::from(index * 593 % 1300),
        })
        .collect()
}
