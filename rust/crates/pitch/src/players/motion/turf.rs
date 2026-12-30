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
pub(crate) fn turf_offset(landing: &Landing, facing: Facing, index: u32) -> Point {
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

#[cfg(test)]
mod tests {
    use alloc::{format, string::String, vec};

    use super::turf_offset;
    use crate::{
        figures::{Facing, Landing},
        stage::Point,
    };

    fn slide(yaw: &[f64], (facing, index): (Facing, u32)) -> String {
        let landing = Landing {
            centre: Point::new(0.0, 100.0),
            share: vec![0.0, 0.5, 1.0],
            yaw: yaw.to_vec(),
        };
        let at = turf_offset(&landing, facing, index);
        format!("{:.2} {:.2}", at.x + 0.0, at.y + 0.0)
    }

    #[test]
    fn a_landing_slides_along_the_tilted_turf() {
        let turns = [
            (Facing::Se, 1),
            (Facing::Se, 2),
            (Facing::Ne, 2),
            (Facing::Nw, 2),
        ];
        let offsets = turns.map(|turn| slide(&[], turn));
        assert_eq!(offsets[..2], ["0.00 -6.25", "0.00 -12.50"]);
        assert!(offsets[2].starts_with("-25.00"));
        assert!(offsets[3].ends_with("12.50"));
        let turned = slide(&[0.0, 0.0, 90.0], (Facing::Se, 2));
        assert!(turned.starts_with("-25.00"));
    }
}
