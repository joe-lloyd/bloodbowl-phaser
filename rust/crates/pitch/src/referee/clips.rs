use alloc::{format, string::String};

use crate::{
    figures::{Facing, index_of},
    maths::{floor, whole},
};

const PACE: f64 = 1.25;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(super) enum Plays {
    Once,
    Round,
}

#[derive(Clone, Copy, Debug)]
pub(super) struct Clip {
    pub(super) name: &'static str,
    pub(super) frames: u32,
    frame_ms: f64,
    plays: Plays,
}

const fn clip(name: &'static str, (frames, frame_ms): (u32, f64), plays: Plays) -> Clip {
    Clip {
        name,
        frames,
        frame_ms,
        plays,
    }
}

pub(super) const fn once(name: &'static str, frames: u32, frame_ms: f64) -> Clip {
    clip(name, (frames, frame_ms), Plays::Once)
}

pub(super) const fn round(name: &'static str, frames: u32, frame_ms: f64) -> Clip {
    clip(name, (frames, frame_ms), Plays::Round)
}

#[derive(Clone, Copy, Debug)]
pub(super) struct Gait {
    pub(super) name: &'static str,
    pub(super) frames: u32,
    pub(super) stride: f64,
}

#[cfg(test)]
pub(super) const DRAWN: [Facing; 5] = [Facing::Ne, Facing::E, Facing::N, Facing::Se, Facing::Nw];

const fn across(facing: Facing) -> Facing {
    match facing {
        Facing::S => Facing::E,
        Facing::Sw => Facing::Ne,
        Facing::W => Facing::N,
        Facing::Se | Facing::E | Facing::Ne | Facing::N | Facing::Nw => facing,
    }
}

impl Gait {
    pub(super) fn is_mirrored(facing: Facing) -> bool {
        across(facing) != facing
    }

    pub(super) fn frame(&self, who: &str, facing: Facing, distance: f64) -> String {
        let steps = index_of(distance * f64::from(self.frames) / self.stride);
        let (facing, index) = (across(facing).word(), steps % self.frames);
        format!("{who}/{}/{facing}/{index}", self.name)
    }
}

impl Clip {
    pub(super) fn length(&self) -> f64 {
        f64::from(self.frames) * self.frame_ms / PACE
    }

    pub(super) fn lasts(&self, trip_ms: f64) -> f64 {
        match self.plays {
            Plays::Once => trip_ms.max(self.length()),
            Plays::Round => trip_ms,
        }
    }

    pub(super) fn frame(&self, who: &str, elapsed: f64) -> String {
        let played = u32::try_from(whole(floor(elapsed * PACE / self.frame_ms))).unwrap_or(0);
        let index = match self.plays {
            Plays::Once => played.min(self.frames - 1),
            Plays::Round => played % self.frames,
        };
        format!("{who}/{}/{index}", self.name)
    }
}

pub(super) const fn beat(ms: f64) -> f64 {
    ms / PACE
}

pub(super) const BAG: &str = "bag/lies/0";
