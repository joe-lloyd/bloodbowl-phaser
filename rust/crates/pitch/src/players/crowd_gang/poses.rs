use alloc::{format, string::String};
use domain::{square::Square, variants::Layout};

use crate::{
    figures::Facing,
    iso::grid_point_to_pixel,
    maths::{floor, lerp, whole},
    stage::Point,
};

const RUN: &[u8] = &[0, 2, 4, 6, 8, 10, 12, 14, 16, 18];
const CHEER: &[u8] = &[0, 3, 6, 9, 12, 15, 18];
const RUN_MS: f64 = 560.0;
const LEAVE_MS: f64 = 2900.0;
pub(super) const BRAWL_MS: f64 = LEAVE_MS + RUN_MS;

#[derive(Clone, Copy)]
pub(super) struct Side {
    into: Square,
    outward: Square,
    along: Square,
}

#[derive(Clone, Copy)]
pub(super) struct Spot {
    along: f64,
    out: f64,
}

impl Spot {
    pub(super) const fn new(along: f64, out: f64) -> Self {
        Self { along, out }
    }

    fn between(self, to: Self, share: f64) -> Self {
        Self::new(
            lerp(self.along, to.along, share),
            lerp(self.out, to.out, share),
        )
    }
}

pub(super) struct Thug {
    pub(super) name: &'static str,
    pub(super) scale: f64,
    pub(super) hits: f64,
    starts: f64,
    from: Spot,
    stands: Spot,
    toward: Spot,
    clip: &'static str,
    frames: &'static [(u16, u8)],
}

pub(super) const ELF: Thug = Thug {
    name: "elf",
    scale: 0.52,
    starts: 560.0,
    hits: 680.0,
    from: Spot::new(-1.7, 2.8),
    stands: Spot::new(-0.85, 0.15),
    toward: Spot::new(1.0, 0.0),
    clip: "block",
    frames: &[
        (0, 0),
        (45, 3),
        (80, 5),
        (120, 7),
        (190, 8),
        (250, 9),
        (330, 11),
        (410, 13),
        (480, 15),
    ],
};

pub(super) const ORC: Thug = Thug {
    name: "orc",
    scale: 0.62,
    starts: 790.0,
    hits: 1240.0,
    from: Spot::new(2.6, 2.8),
    stands: Spot::new(1.75, 0.15),
    toward: Spot::new(-1.0, 0.0),
    clip: "punch",
    frames: &[
        (0, 0),
        (150, 1),
        (390, 2),
        (450, 3),
        (520, 4),
        (600, 5),
        (740, 6),
        (860, 7),
    ],
};

pub(super) const GOBLIN: Thug = Thug {
    name: "goblin",
    scale: 0.6,
    starts: 1740.0,
    hits: 2020.0,
    from: Spot::new(0.5, 3.0),
    stands: Spot::new(0.25, 0.32),
    toward: Spot::new(0.0, -1.0),
    clip: "kick",
    frames: &[
        (0, 0),
        (90, 1),
        (220, 2),
        (280, 3),
        (330, 4),
        (400, 5),
        (560, 6),
        (680, 7),
    ],
};

pub(super) const GANG: [&Thug; 3] = [&ELF, &ORC, &GOBLIN];

fn toward_middle(at: i8, length: i8) -> i8 {
    if i16::from(at) * 2 < i16::from(length) {
        1
    } else {
        -1
    }
}

impl Side {
    pub(super) fn of(layout: &Layout, from: Square, into: Square) -> Self {
        let across = Square::new(from.x, into.y);
        let direction = into.minus(from).direction();
        let (outward, along) = if layout.is_inside(across) {
            (
                Square::new(direction.x, 0),
                Square::new(0, toward_middle(into.y, layout.rows)),
            )
        } else {
            (
                Square::new(0, direction.y),
                Square::new(toward_middle(into.x, layout.cols), 0),
            )
        };
        Self {
            into,
            outward,
            along,
        }
    }

    pub(super) const fn edges(self, exit: Square) -> [Square; 3] {
        let outer = self.into.plus(self.outward);
        [
            exit,
            outer.minus(self.along),
            outer.plus(self.along).plus(self.along),
        ]
    }

    fn offset(self, spot: Spot) -> Point {
        let axis = |along, out| f64::from(along) * spot.along + f64::from(out) * spot.out;
        Point::new(
            axis(self.along.x, self.outward.x),
            axis(self.along.y, self.outward.y),
        )
    }

    pub(super) fn at(self, spot: Spot) -> Point {
        let offset = self.offset(spot);
        grid_point_to_pixel(
            f64::from(self.into.x) + 0.5 + offset.x,
            f64::from(self.into.y) + 0.5 + offset.y,
        )
    }

    pub(super) fn facing(self, toward: Spot) -> Facing {
        let step = self.offset(toward);
        if step.x > 0.0 {
            Facing::E
        } else if step.x < 0.0 {
            Facing::W
        } else if step.y > 0.0 {
            Facing::S
        } else {
            Facing::N
        }
    }
}

pub(super) struct Pose {
    pub(super) frame: String,
    pub(super) at: Point,
    pub(super) alpha: f64,
}

fn looped(frames: &[u8], elapsed: f64, frame_ms: f64) -> u8 {
    let count = usize::try_from(whole(floor(elapsed / frame_ms))).unwrap_or_default();
    frames
        .get(count % frames.len())
        .copied()
        .unwrap_or_default()
}

fn frame(clip: &str, facing: Facing, index: u8) -> String {
    format!("{clip}/{}/{index}", facing.word())
}

impl Thug {
    pub(super) fn key(&self) -> String {
        format!("crowd-gang:{}", self.name)
    }

    fn running(&self, side: Side, (elapsed, outward): (f64, bool)) -> Pose {
        let progress = elapsed / RUN_MS;
        let share = if outward { 1.0 - progress } else { progress };
        let direction = if outward { 1.0 } else { -1.0 };
        let facing = side.facing(Spot::new(0.0, direction));
        Pose {
            frame: frame("run", facing, looped(RUN, elapsed, 50.0)),
            at: side.at(self.from.between(self.stands, share)),
            alpha: (share * RUN_MS / 220.0).clamp(0.0, 1.0),
        }
    }

    fn action_frame(&self, facing: Facing, elapsed: f64) -> String {
        let last = self.frames.last().map_or(0.0, |&(at, _)| f64::from(at));
        if elapsed > last + 100.0 {
            return frame("cheer", facing, looped(CHEER, elapsed - last, 100.0));
        }
        let index = self
            .frames
            .iter()
            .rev()
            .find(|&&(at, _)| f64::from(at) <= elapsed)
            .map_or(0, |&(_, index)| index);
        frame(self.clip, facing, index)
    }

    pub(super) fn pose(&self, side: Side, elapsed: f64) -> Option<Pose> {
        let arrives = self.starts - RUN_MS;
        if elapsed < arrives {
            return None;
        }
        if elapsed < self.starts {
            return Some(self.running(side, (elapsed - arrives, false)));
        }
        if elapsed >= LEAVE_MS {
            return Some(self.running(side, ((elapsed - LEAVE_MS).min(RUN_MS), true)));
        }
        let wind_up = (self.hits - self.starts).min(240.0);
        let drive = (1.0 - (elapsed - self.hits).abs() / wind_up).max(0.0);
        let lunge = 0.3 * drive * drive;
        let spot = Spot::new(
            self.stands.along + self.toward.along * lunge,
            self.stands.out + self.toward.out * lunge,
        );
        Some(Pose {
            frame: self.action_frame(side.facing(self.toward), elapsed - self.starts),
            at: side.at(spot),
            alpha: 1.0,
        })
    }
}
