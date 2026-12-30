use core::f64::consts::PI;

use domain::{skill::Skill, state::player::Player};

use crate::maths::{cos, sin};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum JumpStyle {
    Hop,
    Leap,
    Pogo,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub(crate) struct JumpPose {
    pub progress: f64,
    pub lift: f64,
    pub squash: f64,
    pub tilt: f64,
    pub is_airborne: bool,
}

#[derive(Clone, Copy)]
struct Bounce {
    from: f64,
    to: f64,
    apex: f64,
    ms: f64,
}

struct Motion {
    crouch_ms: f64,
    bounces: &'static [Bounce],
    tilt: f64,
}

const LAND_MS: f64 = 120.0;
const CONTACT: f64 = 0.12;
const LOWEST_FLIGHT: f64 = 20.0;

const fn bounce((from, to): (f64, f64), apex: f64, ms: f64) -> Bounce {
    Bounce { from, to, apex, ms }
}

const HOP: Motion = Motion {
    crouch_ms: 120.0,
    bounces: &[bounce((0.0, 1.0), 28.0, 450.0)],
    tilt: 4.0,
};
const LEAP: Motion = Motion {
    crouch_ms: 120.0,
    bounces: &[bounce((0.0, 1.0), 47.0, 550.0)],
    tilt: 12.0,
};
const POGO: Motion = Motion {
    crouch_ms: 0.0,
    bounces: &[
        bounce((0.0, 0.0), 11.0, 170.0),
        bounce((0.0, 0.0), 14.0, 190.0),
        bounce((0.0, 1.0), 40.0, 500.0),
        bounce((1.0, 1.0), 9.0, 160.0),
    ],
    tilt: 0.0,
};

const fn motion_of(style: JumpStyle) -> &'static Motion {
    match style {
        JumpStyle::Hop => &HOP,
        JumpStyle::Leap => &LEAP,
        JumpStyle::Pogo => &POGO,
    }
}

fn ease(share: f64) -> f64 {
    0.5 - cos(PI * share) / 2.0
}

fn arch(share: f64) -> f64 {
    sin(PI * share)
}

#[must_use]
pub(crate) fn jump_style_of(player: &Player) -> JumpStyle {
    if player.has(Skill::Pogo) {
        JumpStyle::Pogo
    } else if player.has(Skill::Leap) {
        JumpStyle::Leap
    } else {
        JumpStyle::Hop
    }
}

#[must_use]
pub(crate) fn jump_duration(style: JumpStyle) -> f64 {
    let motion = motion_of(style);
    let in_the_air: f64 = motion.bounces.iter().map(|bounce| bounce.ms).sum();
    motion.crouch_ms + in_the_air + LAND_MS
}

fn bounce_pose(bounce: Bounce, share: f64, tilt: f64) -> JumpPose {
    let is_touching = !(CONTACT..=1.0 - CONTACT).contains(&share);
    let is_airborne = bounce.apex >= LOWEST_FLIGHT;
    JumpPose {
        progress: bounce.from + (bounce.to - bounce.from) * ease(share),
        lift: 4.0 * bounce.apex * share * (1.0 - share),
        squash: if is_touching && !is_airborne {
            0.8
        } else {
            0.0
        },
        tilt: tilt * arch(share),
        is_airborne,
    }
}

#[must_use]
pub(crate) fn jump_pose(style: JumpStyle, elapsed: f64) -> JumpPose {
    let motion = motion_of(style);
    let still = JumpPose {
        progress: 0.0,
        lift: 0.0,
        squash: 0.0,
        tilt: 0.0,
        is_airborne: false,
    };
    if elapsed < motion.crouch_ms {
        let squash = arch(elapsed / motion.crouch_ms);
        return JumpPose { squash, ..still };
    }
    let mut left = elapsed - motion.crouch_ms;
    for bounce in motion.bounces {
        if left < bounce.ms {
            return bounce_pose(*bounce, left / bounce.ms, motion.tilt);
        }
        left -= bounce.ms;
    }
    JumpPose {
        progress: 1.0,
        squash: arch((left / LAND_MS).min(1.0)) * 1.1,
        ..still
    }
}
