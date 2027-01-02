use core::f64::consts::{FRAC_PI_2, TAU};

use crate::maths::{cos, floor, lerp, sin, whole};

const RISE_MS: f64 = 430.0;
const ROUND_MS: f64 = 1000.0;
const GLIDE_MS: f64 = 520.0;
const HANGS_AT: f64 = 0.85;
const RADIUS: f64 = 66.0;
const UP: f64 = 0.866;
const FASTER_AT_THE_FOOT: f64 = 0.38;
const CLIMB: f64 = 0.7;
const TAKE_OFF_MS: f64 = 150.0;
const LANDING_LEAN: f64 = -0.2;
const LOOP_FRAMES: i32 = 32;

pub(crate) const LOOP_MS: f64 = RISE_MS + ROUND_MS + GLIDE_MS * HANGS_AT;

#[derive(Clone, Copy, Debug, PartialEq)]
pub(crate) struct LoopPose {
    pub share: f64,
    pub ahead: f64,
    pub lift: f64,
    pub frame: u32,
}

struct Turn {
    share: f64,
    round: f64,
    lean: f64,
}

fn smooth(share: f64) -> f64 {
    let share = share.clamp(0.0, 1.0);
    share * share * (3.0 - 2.0 * share)
}

fn frame_of(lean: f64) -> u32 {
    let nearest = whole(floor(lean / TAU * f64::from(LOOP_FRAMES) + 0.5));
    u32::try_from(nearest.rem_euclid(LOOP_FRAMES)).unwrap_or(0)
}

fn turn_at(elapsed: f64) -> Turn {
    if elapsed < RISE_MS {
        let risen = elapsed / RISE_MS;
        let along = FRAC_PI_2 - CLIMB * (1.0 - risen);
        return Turn {
            share: risen / 2.0,
            round: 0.0,
            lean: along * smooth(elapsed / TAKE_OFF_MS),
        };
    }
    let turned = (elapsed - RISE_MS) / ROUND_MS;
    if turned < 1.0 {
        let round = TAU * turned + FASTER_AT_THE_FOOT * sin(TAU * turned);
        return Turn {
            share: 0.5,
            round,
            lean: FRAC_PI_2 - round,
        };
    }
    let glided = ((elapsed - RISE_MS - ROUND_MS) / GLIDE_MS).min(HANGS_AT);
    Turn {
        share: f64::midpoint(1.0, glided),
        round: 0.0,
        lean: FRAC_PI_2 + CLIMB * glided,
    }
}

pub(crate) fn flip_to_feet(share: f64) -> u32 {
    let dive = FRAC_PI_2 + CLIMB * HANGS_AT;
    frame_of(lerp(dive, LANDING_LEAN, smooth(share)))
}

pub(crate) fn loop_pose(elapsed: f64, apex: f64) -> LoopPose {
    let Turn { share, round, lean } = turn_at(elapsed);
    let arc = 4.0 * apex * share * (1.0 - share);
    LoopPose {
        share,
        ahead: RADIUS * sin(round),
        lift: arc + RADIUS * UP * (1.0 - cos(round)),
        frame: frame_of(lean),
    }
}

#[cfg(test)]
mod tests {
    use super::{LOOP_MS, RISE_MS, ROUND_MS, flip_to_feet, loop_pose};

    #[test]
    fn he_goes_once_over_backwards_hangs_head_first_and_can_still_find_his_feet() {
        let at = |elapsed| loop_pose(elapsed, 70.0);
        assert_eq!((at(0.0).share, at(0.0).lift, at(0.0).frame), (0.0, 0.0, 0));
        let (foot, top) = (at(RISE_MS), at(RISE_MS + ROUND_MS / 2.0));
        assert!((foot.lift - 70.0).abs() < 1e-9);
        assert_eq!(foot.frame, 8);
        assert!(top.lift > 184.0);
        assert!(top.ahead.abs() < 1e-9);
        assert_eq!(top.frame, 24);
        let hangs = at(LOOP_MS);
        assert!((0.9..0.95).contains(&hangs.share));
        assert!((15.0..25.0).contains(&hangs.lift));
        assert_eq!((hangs.frame, flip_to_feet(0.0)), (11, 11));
        assert_eq!(flip_to_feet(1.0), 31);
    }

    #[test]
    fn no_step_of_the_flight_skips_more_than_two_pictures() {
        let frames = (0..=112).map(|step| loop_pose(f64::from(step) * 1000.0 / 60.0, 70.0).frame);
        let frames: alloc::vec::Vec<u32> = frames.collect();
        let steps = frames.array_windows();
        let skips = steps.map(|[from, to]| (to + 32 - from) % 32);
        assert_eq!(skips.filter(|skip| (3..30).contains(skip)).count(), 0);
    }
}
