use alloc::{rc::Rc, vec::Vec};

use domain::{
    commands::SwoopFacing,
    operations::throw_in_template::template_direction,
    rules::{
        pitch_bounds::clamp_to_pitch,
        pitch_squares::{is_on_pitch, is_wall_square, obstacle_kind_at},
        roll_targets::{AccuracyRoll, fumbles},
        throw_teammate::swoop_facing_index,
    },
    square::Square,
    variants::{Format, ObstacleKind},
};

use crate::{
    board_memo::Family,
    cells::{Cells, Key, key},
    desk::Ground,
};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Fall {
    On(Square),
    AgainstWall(Square),
    Out,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Place {
    pub fall: Fall,
    pub share: f64,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub enum Scatter {
    TeamMate,
    Bullseye,
    Bomb,
    Pass,
}

pub const STEPS: [Square; 8] = [
    Square::new(-1, -1),
    Square::new(0, -1),
    Square::new(1, -1),
    Square::new(-1, 0),
    Square::new(1, 0),
    Square::new(-1, 1),
    Square::new(0, 1),
    Square::new(1, 1),
];
const SWOOP_SHARE: f64 = 1.0 / 36.0;

#[derive(Default)]
struct Tally {
    places: Vec<Place>,
    on: Cells<u8>,
    against: Cells<u8>,
    out: u8,
}

impl Tally {
    fn slot(&mut self, fall: Fall) -> usize {
        let next = u8::try_from(self.places.len().wrapping_add(1)).unwrap_or(0);
        let (known, at) = match fall {
            Fall::On(square) => (&mut self.on, key(square)),
            Fall::AgainstWall(square) => (&mut self.against, key(square)),
            Fall::Out if self.out == 0 => {
                self.out = next;
                return usize::from(next);
            }
            Fall::Out => return usize::from(self.out),
        };
        if known.at(at) == 0 {
            known.put(at, next);
        }
        usize::from(known.at(at))
    }

    fn add(&mut self, fall: Fall, share: f64) {
        let slot = self.slot(fall).wrapping_sub(1);
        match self.places.get_mut(slot) {
            Some(place) => place.share += share,
            None => self.places.push(Place { fall, share }),
        }
    }
}

#[derive(Clone, Copy)]
struct Step {
    at: Square,
    before: Square,
}

fn is_hard(format: &Format, at: Square) -> bool {
    is_wall_square(format, at) || obstacle_kind_at(format, at) == Some(ObstacleKind::MarketStall)
}

fn does_fly_over(format: &Format, at: Square) -> bool {
    is_on_pitch(format, at) && !is_hard(format, at)
}

fn left_flight(format: &Format, Step { at, before }: Step) -> Fall {
    if is_hard(format, at) {
        Fall::AgainstWall(before)
    } else {
        Fall::Out
    }
}

struct Spread<'a> {
    format: &'a Format,
    scatter: Scatter,
    tally: Tally,
}

impl Spread<'_> {
    fn is_inside(&self, at: Square) -> bool {
        match self.scatter {
            Scatter::TeamMate | Scatter::Bullseye => does_fly_over(self.format, at),
            Scatter::Bomb | Scatter::Pass => is_on_pitch(self.format, at),
        }
    }

    fn leaving(&self, step: Step) -> Fall {
        match self.scatter {
            Scatter::TeamMate | Scatter::Bullseye => left_flight(self.format, step),
            Scatter::Bomb => Fall::On(clamp_to_pitch(self.format, step.at)),
            Scatter::Pass => Fall::Out,
        }
    }

    fn visit(&mut self, step: Step, rolls: i32, share: f64) {
        if !self.is_inside(step.at) {
            self.tally.add(self.leaving(step), share);
        } else if rolls == 0 {
            self.tally.add(Fall::On(step.at), share);
        } else {
            for way in STEPS {
                self.visit(
                    Step {
                        at: step.at.plus(way),
                        before: step.at,
                    },
                    rolls - 1,
                    share / 8.0,
                );
            }
        }
    }
}

struct Scatters;

impl Family for Scatters {
    type Key = (Scatter, Key);
    type Value = Rc<[Place]>;
}

const fn rolls_of(scatter: Scatter) -> i32 {
    match scatter {
        Scatter::Bullseye => 2,
        Scatter::TeamMate | Scatter::Bomb | Scatter::Pass => 3,
    }
}

#[must_use]
pub fn scatter_from(ground: &Ground, aim: Square, scatter: Scatter) -> Rc<[Place]> {
    ground.memo.get_or::<Scatters>((scatter, key(aim)), || {
        let mut spread = Spread {
            format: &ground.format,
            scatter,
            tally: Tally::default(),
        };
        spread.visit(
            Step {
                at: aim,
                before: aim,
            },
            rolls_of(scatter),
            1.0,
        );
        spread.tally.places.into()
    })
}

struct Swoops;

impl Family for Swoops {
    type Key = (SwoopFacing, Key);
    type Value = Rc<[Place]>;
}

fn swoop_end(format: &Format, aim: Square, (way, far): (Square, i32)) -> Fall {
    let mut before = aim;
    for _ in 0..far {
        let at = before.plus(way);
        if !does_fly_over(format, at) {
            return left_flight(format, Step { at, before });
        }
        before = at;
    }
    Fall::On(before)
}

#[must_use]
pub fn swoop_from(ground: &Ground, aim: Square, facing: SwoopFacing) -> Rc<[Place]> {
    ground.memo.get_or::<Swoops>((facing, key(aim)), || {
        let mut tally = Tally::default();
        for way in (1..=6).filter_map(|roll| template_direction(swoop_facing_index(facing), roll)) {
            for far in 1..=6 {
                tally.add(swoop_end(&ground.format, aim, (way, far)), SWOOP_SHARE);
            }
        }
        tally.places.into()
    })
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct AccuracyCounts {
    pub accurate: i32,
    pub fumble: i32,
}

#[must_use]
pub fn accuracy_counts(pa: i32, modifier: i32, kind: AccuracyRoll) -> AccuracyCounts {
    let mut counts = AccuracyCounts {
        accurate: 0,
        fumble: 0,
    };
    for roll in 1..=6 {
        if fumbles(roll, modifier, kind) {
            counts.fumble += 1;
        } else if roll == 6 || (roll + modifier).min(6) >= pa {
            counts.accurate += 1;
        }
    }
    counts
}
