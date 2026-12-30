use alloc::rc::Rc;
use core::f64::consts::{FRAC_PI_2, PI};

use super::curves::to_the_2_2;
use crate::{
    figures::{Clip, Facing, Figure, Pose, index_of, round},
    maths::sin,
};

pub(crate) const BARGE_MS: f64 = 520.0;
pub(crate) const BARGE_CONTACT_MS: f64 = 290.0;
pub(crate) const STAGGER_MS: f64 = 460.0;
pub(crate) const KNOCK_MS: f64 = 640.0;
pub(crate) const CHAIN_PUSH_DELAY_MS: f64 = BARGE_CONTACT_MS + 130.0;
pub(crate) const KNOCK_LAND_MS: f64 = 340.0;

const KNOCK_LANDED: f64 = 0.4;
const RECOIL: f64 = 0.2;
const BARGE_REACH: f64 = 0.42;
const WIND_UP: f64 = 0.08;
const WIND_UP_MS: f64 = 150.0;
const HOLD_UNTIL_MS: f64 = 370.0;
const BARGE_FRAMES: [f64; 6] = [0.0, 80.0, 150.0, 220.0, 290.0, 380.0];
const STAGGER_FRAMES: [f64; 6] = [0.0, 60.0, 150.0, 250.0, 340.0, 410.0];

#[derive(Clone)]
pub(crate) struct PushBody {
    pub art: Rc<Figure>,
    pub facing: Facing,
    pub is_posed: bool,
}

impl PushBody {
    fn last(&self, clip: Clip) -> f64 {
        f64::from(self.art.count(clip)) - 1.0
    }

    const fn pose(&self, clip: Clip, index: u32) -> Pose {
        Pose::new(clip, self.facing, index)
    }
}

fn frame_at(starts: [f64; 6], elapsed: f64) -> u32 {
    let begun = (0_u32..).zip(starts).filter(|(_, at)| elapsed >= *at);
    begun.last().map_or(0, |(index, _)| index)
}

#[must_use]
pub(crate) fn barge_frame(body: &PushBody, elapsed: f64) -> Pose {
    if body.is_posed {
        return body.pose(Clip::Barge, frame_at(BARGE_FRAMES, elapsed));
    }
    let share = elapsed.min(BARGE_MS) / BARGE_MS;
    body.pose(Clip::Block, round(body.last(Clip::Block) * share))
}

#[must_use]
pub(crate) fn barge_reach(elapsed: f64) -> f64 {
    if elapsed < WIND_UP_MS {
        return -WIND_UP * sin(elapsed / WIND_UP_MS * FRAC_PI_2);
    }
    if elapsed < BARGE_CONTACT_MS {
        let drive = (elapsed - WIND_UP_MS) / (BARGE_CONTACT_MS - WIND_UP_MS);
        return -WIND_UP + (BARGE_REACH + WIND_UP) * drive * drive;
    }
    if elapsed < HOLD_UNTIL_MS {
        return BARGE_REACH;
    }
    let back = ((elapsed - HOLD_UNTIL_MS) / (BARGE_MS - HOLD_UNTIL_MS)).min(1.0);
    BARGE_REACH * (1.0 - back * back * (3.0 - 2.0 * back))
}

#[must_use]
pub(crate) fn stagger_frame(body: &PushBody, elapsed: f64) -> Pose {
    if body.is_posed {
        return body.pose(Clip::Stagger, frame_at(STAGGER_FRAMES, elapsed));
    }
    let reel = sin(PI * (elapsed / STAGGER_MS).min(1.0));
    body.pose(Clip::Fall, round(RECOIL * body.last(Clip::Fall) * reel))
}

#[must_use]
pub(crate) fn knock_frame(body: &PushBody, elapsed: f64) -> Pose {
    let falling = elapsed.min(KNOCK_LAND_MS) / KNOCK_LAND_MS;
    let settling = (elapsed - KNOCK_LAND_MS).max(0.0) / (KNOCK_MS - KNOCK_LAND_MS);
    let phase = falling * KNOCK_LANDED + settling * (1.0 - KNOCK_LANDED);
    let last = body.last(Clip::Fall);
    let index = (1 + index_of(phase * last)).min(index_of(last));
    body.pose(Clip::Fall, index)
}

#[must_use]
pub(crate) fn stagger_progress(share: f64) -> f64 {
    1.0 - to_the_2_2(1.0 - share.min(1.0))
}
