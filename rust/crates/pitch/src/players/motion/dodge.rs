use alloc::rc::Rc;
use core::f64::consts::FRAC_PI_2;

use super::curves::to_the_1_65;
use crate::{
    figures::{Clip, Facing, Figure, Pose, facing_for_step, index_of, round},
    maths::sin,
    stage::Point,
};

pub(crate) const CONTACT_MS: f64 = 190.0;
pub(crate) const SWING_MS: f64 = 490.0;

const FALL_TIMES: [f64; 7] = [72.0, 120.0, 163.0, 205.0, 252.0, 304.0, 371.0];
const FALL_MS: f64 = 490.0;
const SLIP_MS: f64 = 510.0;
const DODGE_POSES: u32 = 6;
const SWING_POSES: u32 = 5;
const SWING_WAIT_MS: f64 = 130.0;
const SWING_POSE_MS: f64 = 45.0;

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct DodgeMotion {
    pub duration: f64,
    pub has_failed: bool,
    pub marker: Option<Point>,
}

#[derive(Clone)]
pub(crate) struct DodgeBody {
    pub art: Rc<Figure>,
    pub facing: Facing,
    pub is_smooth: bool,
}

impl DodgeBody {
    const fn pose(&self, clip: Clip, index: u32) -> Pose {
        Pose::new(clip, self.facing, index)
    }

    fn last(&self, clip: Clip) -> f64 {
        f64::from(self.art.count(clip)) - 1.0
    }

    fn run(&self, phase: f64) -> Pose {
        let count = self.art.count(Clip::Run);
        let index = index_of(phase * f64::from(count));
        self.pose(Clip::Run, index.checked_rem(count).unwrap_or(0))
    }

    fn slip(&self, phase: f64) -> Pose {
        let index = index_of(phase * 10.0).checked_sub(1);
        match index.filter(|index| self.is_smooth && *index < DODGE_POSES) {
            Some(index) => self.pose(Clip::Dodge, index),
            None => self.run(phase),
        }
    }
}

impl DodgeMotion {
    #[must_use]
    pub fn spill(height: f64) -> Self {
        Self {
            duration: dodge_duration(height),
            has_failed: true,
            marker: None,
        }
    }

    #[must_use]
    pub fn past(marker: Option<Point>, fall_height: Option<f64>) -> Self {
        Self {
            duration: fall_height.map_or(SLIP_MS, dodge_duration),
            has_failed: fall_height.is_some(),
            marker,
        }
    }
}

fn dodge_duration(height: f64) -> f64 {
    CONTACT_MS + FALL_MS * (height / 50.0).clamp(0.87, 1.19)
}

#[must_use]
pub(crate) fn dodge_ease(motion: &DodgeMotion, share: f64) -> f64 {
    let contact = CONTACT_MS / motion.duration;
    if share <= contact {
        let started = share / contact;
        return 0.16 * started * started;
    }
    let slide = (share - contact) / (1.0 - contact);
    if motion.has_failed {
        1.0 - 0.84 * to_the_1_65(1.0 - slide)
    } else {
        0.16 + 0.84 * slide
    }
}

#[must_use]
pub(crate) fn spill_facing(from: Point, to: Point, body: &DodgeBody) -> Facing {
    let facing = if body.is_smooth {
        facing_for_step(from, to)
    } else {
        facing_for_step(to, from)
    };
    facing.unwrap_or(body.facing)
}

#[must_use]
pub(crate) fn dodge_frame(body: &DodgeBody, motion: &DodgeMotion, elapsed: f64) -> Pose {
    if !motion.has_failed {
        return body.slip(elapsed / motion.duration);
    }
    let fall = FALL_MS * (elapsed - CONTACT_MS) / (motion.duration - CONTACT_MS);
    if fall < 25.0 {
        return body.run(elapsed / CONTACT_MS * 0.26);
    }
    let begun = (1_u32..).zip(FALL_TIMES).filter(|(_, at)| fall >= *at);
    let index = begun.last().map_or(0, |(index, _)| index);
    if body.is_smooth {
        return body.pose(Clip::Spill, index);
    }
    let share = 0.32 + 0.68 * f64::from(index) / 7.0;
    body.pose(Clip::Fall, round(body.last(Clip::Fall) * share))
}

#[must_use]
pub(crate) fn swing_frame(body: &DodgeBody, elapsed: f64) -> Pose {
    let swung = elapsed - SWING_WAIT_MS;
    let index = index_of(swung / SWING_POSE_MS);
    if body.is_smooth && swung >= 0.0 && index < SWING_POSES {
        return body.pose(Clip::Swing, index);
    }
    let share = elapsed / SWING_MS;
    body.pose(Clip::Block, round(body.last(Clip::Block) * share))
}

#[must_use]
pub(crate) fn swing_reach(elapsed: f64) -> f64 {
    let peak = if elapsed < CONTACT_MS {
        elapsed / CONTACT_MS
    } else {
        (SWING_MS - elapsed) / (SWING_MS - CONTACT_MS)
    };
    let reach = sin(peak * FRAC_PI_2);
    reach * reach
}
