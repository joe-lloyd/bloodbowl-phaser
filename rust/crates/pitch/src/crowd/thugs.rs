use super::side::{Side, Spot};
use crate::{
    figures::Facing,
    maths::{floor, whole},
    stage::Point,
};
use alloc::{format, string::String};

const RUN: &[u8] = &[0, 2, 4, 6, 8, 10, 12, 14, 16, 18];
const CHEER: &[u8] = &[0, 3, 6, 9, 12, 15, 18];
const RUN_MS: f64 = 560.0;
const LEAVE_MS: f64 = 2900.0;
pub(super) const BRAWL_MS: f64 = LEAVE_MS + RUN_MS;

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

pub(super) struct Pose {
    pub(super) frame: String,
    pub(super) at: Point,
    pub(super) alpha: f64,
}

pub(super) fn looped(frames: &[u8], elapsed: f64, frame_ms: f64) -> u8 {
    let count = usize::try_from(whole(floor(elapsed / frame_ms))).unwrap_or_default();
    frames
        .get(count % frames.len())
        .copied()
        .unwrap_or_default()
}

pub(super) fn frame(clip: &str, facing: Facing, index: u8) -> String {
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
