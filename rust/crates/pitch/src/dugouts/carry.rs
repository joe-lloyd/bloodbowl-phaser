use alloc::vec::Vec;

use super::{medic::MedicClip, routes::Bearing};
use crate::{
    figures::{Facing, facing_for_step, index_of},
    maths::hypot,
    stage::Point,
};

pub(super) const BED: f64 = 9.7;
pub(super) const SLOT: f64 = 38.7;
pub(super) const ON_BED: u32 = 24;
pub(super) const PATIENT_LIFT: f64 = 9.43;

const SPEED: f64 = 218.4 * 0.65;
const STRIDE: f64 = 30.33;
const STEPS: u32 = 10;
const PICKUP_FRAMES: f64 = 39.0;
const PICKUP_FPS: f64 = 24.0;
const PICKUP_MS: f64 = 1000.0 * PICKUP_FRAMES / PICKUP_FPS;
const LONGEST_LEG_MS: f64 = (7200.0 - PICKUP_MS) / 2.0;
const FIRST_ACROSS: f64 = 32.61;

#[derive(Clone, Copy)]
pub(super) struct Track {
    pub(super) across: f64,
    pub(super) bed: f64,
    pub(super) up: f64,
}

const fn track(across: f64, bed: f64, up: f64) -> Track {
    Track { across, bed, up }
}

const TRACK: [Track; 39] = [
    track(FIRST_ACROSS, -0.84, 0.0),
    track(FIRST_ACROSS, -3.1, 0.0),
    track(FIRST_ACROSS, -5.37, 0.0),
    track(FIRST_ACROSS, -6.4, 0.0),
    track(FIRST_ACROSS, -6.4, 0.0),
    track(FIRST_ACROSS, -6.4, 0.0),
    track(FIRST_ACROSS, -6.4, 0.0),
    track(FIRST_ACROSS, -6.4, 0.0),
    track(FIRST_ACROSS, -6.4, 0.0),
    track(FIRST_ACROSS, -6.4, 0.0),
    track(FIRST_ACROSS, -6.4, 0.0),
    track(FIRST_ACROSS, -6.4, 0.0),
    track(FIRST_ACROSS, -6.4, 0.0),
    track(FIRST_ACROSS, -6.4, 0.0),
    track(FIRST_ACROSS, -6.4, 0.0),
    track(FIRST_ACROSS, -6.4, 0.0),
    track(FIRST_ACROSS, -6.4, 0.53),
    track(FIRST_ACROSS, -6.4, 2.54),
    track(31.63, -6.4, 5.45),
    track(27.13, -6.4, 7.99),
    track(20.29, -6.4, 8.92),
    track(12.64, -6.4, 8.79),
    track(5.72, -6.4, 7.58),
    track(1.07, -6.4, 5.3),
    track(-0.01, -6.4, 3.39),
    track(-0.05, -6.4, 3.86),
    track(-0.01, -6.4, 3.27),
    track(0.0, -6.4, 3.2),
    track(0.0, -6.4, 3.2),
    track(0.0, -6.4, 3.2),
    track(0.0, -6.4, 3.2),
    track(0.0, -6.4, 3.2),
    track(0.0, -6.4, 3.2),
    track(0.0, -6.4, 3.2),
    track(0.0, -6.4, 3.2),
    track(0.0, -5.2, 4.39),
    track(0.0, -2.75, 6.84),
    track(0.0, -0.63, 8.97),
    track(0.0, -0.17, PATIENT_LIFT),
];

#[derive(Clone, Copy)]
pub(super) struct Leg {
    pub(super) from: Point,
    pub(super) to: Point,
    pub(super) bearing: Bearing,
    pub(super) home: Facing,
    pub(super) outbound: Facing,
    start: f64,
    end: f64,
}

#[derive(Clone, Copy)]
pub(super) struct CarryPose {
    pub(super) leg: Leg,
    pub(super) clip: MedicClip,
    pub(super) frame: u32,
    pub(super) share: f64,
}

pub(super) struct CarryPath {
    first: Leg,
    rest: Vec<Leg>,
    leg_ms: f64,
}

impl CarryPose {
    pub(super) fn track(&self) -> Option<Track> {
        let place = usize::try_from(self.frame).ok()?;
        let is_lifting = self.clip == MedicClip::Pickup;
        TRACK.get(place).copied().filter(|_| is_lifting)
    }
}

impl CarryPath {
    pub(super) fn along(route: &[Point]) -> Option<Self> {
        let mut legs: Vec<Leg> = Vec::new();
        let mut distance = 0.0;
        for [point, to] in route.array_windows() {
            let (Some(home), Some(outbound)) =
                (facing_for_step(*point, *to), facing_for_step(*to, *point))
            else {
                continue;
            };
            let bearing = Bearing::new(*point, *to);
            let across = if legs.is_empty() { -FIRST_ACROSS } else { 0.0 };
            let offset = bearing.project(0.0, across);
            let from = Point::new(point.x + offset.x, point.y + offset.y);
            let start = distance;
            distance += hypot(to.x - from.x, (to.y - from.y) * 2.0);
            legs.push(Leg {
                from,
                to: *to,
                bearing,
                home,
                outbound,
                start,
                end: distance,
            });
        }
        let (first, rest) = legs.split_first()?;
        Some(Self {
            first: *first,
            rest: rest.to_vec(),
            leg_ms: (1000.0 * distance / SPEED).min(LONGEST_LEG_MS),
        })
    }

    pub(super) fn duration(&self) -> f64 {
        2.0 * self.leg_ms + PICKUP_MS
    }

    fn end(&self) -> f64 {
        self.rest.last().unwrap_or(&self.first).end
    }

    fn leg_at(&self, distance: f64) -> Leg {
        let mut legs = core::iter::once(self.first).chain(self.rest.iter().copied());
        let last = *self.rest.last().unwrap_or(&self.first);
        legs.find(|leg| leg.end >= distance).unwrap_or(last)
    }

    pub(super) fn pose(&self, time: f64) -> CarryPose {
        let elapsed = time - self.leg_ms;
        if (0.0..PICKUP_MS).contains(&elapsed) {
            return CarryPose {
                leg: self.first,
                clip: MedicClip::Pickup,
                frame: index_of(elapsed * PICKUP_FPS / 1000.0),
                share: 0.0,
            };
        }
        let end = self.end();
        let is_outbound = elapsed < 0.0;
        let away = if is_outbound {
            -elapsed
        } else {
            elapsed - PICKUP_MS
        };
        let distance = end * away / self.leg_ms;
        let leg = self.leg_at(distance);
        let travelled = if is_outbound {
            end - distance
        } else {
            distance
        };
        CarryPose {
            leg,
            clip: if is_outbound {
                MedicClip::Dash
            } else {
                MedicClip::Run
            },
            frame: index_of(travelled * f64::from(STEPS) / STRIDE) % STEPS,
            share: (distance - leg.start) / (leg.end - leg.start),
        }
    }
}

#[cfg(test)]
mod tests {
    use alloc::{format, string::String};

    use super::{CarryPath, MedicClip};
    use crate::stage::Point;

    #[test]
    fn medics_run_out_lift_the_player_and_carry_him_home() {
        let route = [(0.0, 0.0), (200.0, 100.0), (400.0, 100.0)].map(Point::from);
        let path = CarryPath::along(&route).unwrap();
        let told: [String; 5] = [0.0, 1000.0, 2788.0, 3500.0, 5000.0].map(|time| {
            let pose = path.pose(time);
            let clip = match pose.clip {
                MedicClip::Dash => "dash",
                MedicClip::Pickup => "pickup",
                MedicClip::Run => "run",
            };
            let side = pose.leg.home.word();
            format!("{clip} {} {side} {:.3}", pose.frame, pose.share)
        });
        assert_eq!(format!("{:.1}", path.duration()), "7200.0");
        assert_eq!(
            told,
            [
                "dash 0 ne 1.000",
                "dash 7 ne 0.131",
                "pickup 0 e 0.000",
                "pickup 17 e 0.000",
                "run 3 e 0.359",
            ]
        );
    }
}
