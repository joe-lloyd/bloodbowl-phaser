use crate::{figures::index_of, maths::lerp};

const RUN_UP_MS: f64 = 220.0;
const POSES_AT: [f64; 7] = [0.0, 120.0, 220.0, 300.0, 380.0, 510.0, 700.0];
const SWUNG_MS: f64 = 860.0;
const STRIDE_MS: f64 = 28.0;
const SHORT_OF_TARGET: f64 = 22.0;

pub(crate) const KICK_CONTACT_MS: f64 = RUN_UP_MS + POSES_AT[3];
pub(crate) const KICK_MS: f64 = RUN_UP_MS + SWUNG_MS + RUN_UP_MS;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum KickPose {
    Running(u32),
    Kicking(u32),
}

pub(crate) fn kick_pose(elapsed: f64) -> KickPose {
    let swung = elapsed - RUN_UP_MS;
    if !(0.0..SWUNG_MS).contains(&swung) {
        let stepped = elapsed.min(KICK_MS - elapsed).max(0.0);
        return KickPose::Running(index_of(stepped / STRIDE_MS));
    }
    let begun = POSES_AT.iter().filter(|at| **at <= swung).count();
    KickPose::Kicking(u32::try_from(begun.saturating_sub(1)).unwrap_or(0))
}

pub(crate) fn kick_reach(elapsed: f64, distance: f64) -> f64 {
    let there = (distance - SHORT_OF_TARGET).max(0.0) / distance.max(1.0);
    let back = elapsed - RUN_UP_MS - SWUNG_MS;
    let share = if back > 0.0 {
        1.0 - back / RUN_UP_MS
    } else {
        elapsed / RUN_UP_MS
    };
    let share = share.clamp(0.0, 1.0);
    lerp(0.0, there, share * share * (3.0 - 2.0 * share))
}

#[cfg(test)]
mod tests {
    use super::{KICK_CONTACT_MS, KICK_MS, KickPose, kick_pose, kick_reach};

    #[test]
    fn the_boot_lands_beside_the_player_who_is_down_and_the_kicker_goes_back() {
        assert!(kick_reach(0.0, 55.0).abs() < 1e-9);
        let gap = 55.0 * (1.0 - kick_reach(KICK_CONTACT_MS, 55.0));
        assert!((gap - 22.0).abs() < 1e-9);
        assert!(kick_reach(KICK_MS, 55.0).abs() < 1e-9);
        assert!(kick_reach(KICK_CONTACT_MS, 10.0).abs() < 1e-9);
        assert_eq!(kick_pose(0.0), KickPose::Running(0));
        assert_eq!(kick_pose(KICK_CONTACT_MS), KickPose::Kicking(3));
        assert_eq!(kick_pose(KICK_MS - 221.0), KickPose::Kicking(6));
        assert_eq!(kick_pose(KICK_MS - 90.0), KickPose::Running(3));
        assert_eq!(kick_pose(KICK_MS), KickPose::Running(0));
    }
}
