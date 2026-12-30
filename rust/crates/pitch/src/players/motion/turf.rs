use core::f64::consts::PI;

use crate::{
    figures::{Facing, Landing},
    maths::{cos, sin},
    stage::Point,
};

const PX_PER_UNIT: f64 = 0.25;
const TILT: f64 = 0.5;

const fn turn_of(facing: Facing) -> f64 {
    match facing {
        Facing::S => -45.0,
        Facing::Se => 0.0,
        Facing::E => 45.0,
        Facing::Ne => 90.0,
        Facing::N => 135.0,
        Facing::Nw => 180.0,
        Facing::W => -135.0,
        Facing::Sw => -90.0,
    }
}

#[must_use]
pub fn turf_offset(landing: &Landing, facing: Facing, index: u32) -> Point {
    let at = |list: &[f64]| {
        let place = usize::try_from(index).ok()?;
        list.get(place).copied()
    };
    let share = at(&landing.share).unwrap_or(0.0) * PX_PER_UNIT;
    let (x, y) = (landing.centre.x * share, landing.centre.y * share);
    let turn = (turn_of(facing) + at(&landing.yaw).unwrap_or(0.0)) * PI / 180.0;
    let (sine, cosine) = (sin(turn), cos(turn));
    Point::new(cosine * x - sine * y, -(sine * x + cosine * y) * TILT)
}
