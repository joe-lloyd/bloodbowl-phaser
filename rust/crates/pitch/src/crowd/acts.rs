use alloc::string::String;
use core::f64::consts::TAU;

use super::{
    side::{Side, Spot},
    thugs::{frame, looped},
};
use crate::{
    figures::Facing,
    maths::{floor, whole},
    stage::Point,
};

const RUN: &[u8] = &[0, 4, 8, 12, 16];
const FADE_MS: f64 = 220.0;
const SPIN_FACING_MS: f64 = 60.0;

#[derive(Clone, Copy)]
pub(super) enum Way {
    In,
    Out,
    Along,
    Back,
    Front,
    Target,
    Spin,
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum Play {
    Once,
    Loops,
}

#[derive(Clone, Copy)]
pub(super) struct Step {
    at: f64,
    clip: &'static str,
    frames: &'static [u8],
    frame_ms: f64,
    way: Way,
    play: Play,
    to: Option<Spot>,
    flip: f64,
}

impl Step {
    pub(super) const fn new(
        (at, way): (f64, Way),
        clip: &'static str,
        (frames, frame_ms): (&'static [u8], f64),
    ) -> Self {
        Self {
            at,
            clip,
            frames,
            frame_ms,
            way,
            play: Play::Once,
            to: None,
            flip: 0.0,
        }
    }

    pub(super) const fn run((at, way): (f64, Way), to: Spot, frame_ms: f64) -> Self {
        Self::new((at, way), "run", (RUN, frame_ms))
            .looping()
            .going(to)
    }

    pub(super) const fn hold((at, way): (f64, Way), frame: &'static [u8]) -> Self {
        Self::new((at, way), "pass", (frame, 1.0))
    }

    pub(super) const fn looping(mut self) -> Self {
        self.play = Play::Loops;
        self
    }

    pub(super) const fn going(mut self, to: Spot) -> Self {
        self.to = Some(to);
        self
    }

    pub(super) const fn flipping(mut self, height: f64) -> Self {
        self.flip = height;
        self
    }

    fn index(&self, elapsed: f64) -> u8 {
        let since = elapsed - self.at;
        if self.play == Play::Loops {
            return looped(self.frames, since, self.frame_ms);
        }
        let played = usize::try_from(whole(floor(since / self.frame_ms))).unwrap_or_default();
        let last = self.frames.last().copied().unwrap_or_default();
        self.frames.get(played).copied().unwrap_or(last)
    }

    fn facing(&self, elapsed: f64, (side, target): (Side, Facing)) -> Facing {
        match self.way {
            Way::In => side.facing(Spot::new(0.0, -1.0)),
            Way::Out => side.facing(Spot::new(0.0, 1.0)),
            Way::Along => side.facing(Spot::new(1.0, 0.0)),
            Way::Back => side.facing(Spot::new(-1.0, 0.0)),
            Way::Front => Facing::S,
            Way::Target => target,
            Way::Spin => {
                let turned = whole(floor((elapsed - self.at) / SPIN_FACING_MS));
                let turned = usize::try_from(turned).unwrap_or_default();
                let facing = Facing::ALL.get(turned % Facing::ALL.len());
                facing.copied().unwrap_or(target)
            }
        }
    }
}

#[derive(Clone, Copy)]
pub(super) enum Fades {
    In,
    Out,
}

pub(super) struct Act {
    pub(super) from: Spot,
    pub(super) steps: &'static [Step],
    pub(super) ends: f64,
    pub(super) fades: Fades,
}

pub(super) struct ActPose {
    pub(super) frame: String,
    pub(super) offset: Point,
    pub(super) alpha: f64,
    pub(super) turn: f64,
    pub(super) lift: f64,
}

impl Act {
    fn spot(&self, (index, step): (usize, &Step), elapsed: f64) -> (Spot, f64) {
        let before = self.steps.iter().take(index);
        let start = before.rev().find_map(|step| step.to).unwrap_or(self.from);
        let until = self.steps.get(index + 1).map_or(self.ends, |next| next.at);
        let share = ((elapsed - step.at) / (until - step.at)).clamp(0.0, 1.0);
        (start.between(step.to.unwrap_or(start), share), share)
    }

    pub(super) fn pose(&self, elapsed: f64, stage: (Side, Facing)) -> Option<ActPose> {
        let begun = self.steps.iter().enumerate().rev();
        let (index, step) = begun.into_iter().find(|(_, step)| step.at <= elapsed)?;
        let (spot, share) = self.spot((index, step), elapsed);
        let fade = match self.fades {
            Fades::In => elapsed,
            Fades::Out => self.ends - elapsed,
        };
        let is_flipping = step.flip > 0.0;
        Some(ActPose {
            frame: frame(step.clip, step.facing(elapsed, stage), step.index(elapsed)),
            offset: stage.0.offset(spot),
            alpha: (fade / FADE_MS).clamp(0.0, 1.0),
            turn: if is_flipping { share * TAU } else { 0.0 },
            lift: 4.0 * step.flip * share * (1.0 - share),
        })
    }
}
