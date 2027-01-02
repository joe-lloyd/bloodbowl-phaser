use core::f64::consts::PI;

use crate::maths::sin;

const POSES: [(f64, u32); 10] = [
    (0.0, 0),
    (110.0, 1),
    (PLANTED_MS, PLANTED_POSE),
    (265.0, 3),
    (370.0, 4),
    (470.0, 5),
    (570.0, 4),
    (670.0, 5),
    (770.0, 6),
    (850.0, 7),
];
const HOP: f64 = 9.0;

pub(crate) const PLANTED_POSE: u32 = 2;
pub(crate) const LYING_POSE: u32 = 7;
pub(crate) const PLANTED_MS: f64 = 200.0;
pub(crate) const PLANT_MS: f64 = 950.0;

pub(crate) fn plant_pose(elapsed: f64) -> u32 {
    let begun = POSES.iter().rev().find(|(at, _)| *at <= elapsed);
    begun.map_or(0, |(_, pose)| *pose)
}

pub(crate) fn plant_hop(elapsed: f64) -> f64 {
    HOP * sin(PI * (elapsed / PLANTED_MS).clamp(0.0, 1.0))
}

#[cfg(test)]
mod tests {
    use super::{LYING_POSE, PLANT_MS, PLANTED_MS, PLANTED_POSE, plant_hop, plant_pose};

    #[test]
    fn the_face_hits_the_grass_then_the_legs_kick_and_drop() {
        assert_eq!(plant_pose(0.0), 0);
        assert_eq!(plant_pose(PLANTED_MS - 1.0), 1);
        assert_eq!(plant_pose(PLANTED_MS), PLANTED_POSE);
        assert_eq!([400.0, 500.0, 600.0, 700.0].map(plant_pose), [4, 5, 4, 5]);
        assert_eq!(plant_pose(PLANT_MS), LYING_POSE);
        assert!((plant_hop(PLANTED_MS / 2.0) - 9.0).abs() < 1e-9);
        assert!(plant_hop(PLANT_MS).abs() < 1e-9);
    }
}
