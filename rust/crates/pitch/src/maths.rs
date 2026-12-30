use core::f64::consts::{FRAC_2_PI, PI, TAU};

pub(crate) fn number_or_zero(json: &domain::json::Json) -> f64 {
    use domain::json::Json;
    match json {
        Json::Real(value) => *value,
        Json::Whole(value) => i32::try_from(*value).map_or(0.0, f64::from),
        Json::Null | Json::Flag(_) | Json::Text(_) | Json::List(_) | Json::Record(_) => 0.0,
    }
}

const HALF_PI_HIGH: f64 = 1.570_796_326_734_125_6;
const HALF_PI_LOW: f64 = 6.077_100_506_506_192e-11;
const SINE: [f64; 6] = [
    -1.666_666_666_666_663_2e-1,
    8.333_333_333_322_49e-3,
    -1.984_126_982_985_795e-4,
    2.755_731_370_707_006_8e-6,
    -2.505_076_025_340_686_3e-8,
    1.589_690_995_211_55e-10,
];
const COSINE: [f64; 6] = [
    4.166_666_666_666_66e-2,
    -1.388_888_888_887_411e-3,
    2.480_158_728_947_673e-5,
    -2.755_731_435_139_066_3e-7,
    2.087_572_321_298_175e-9,
    -1.135_964_755_778_819_5e-11,
];
const FRACTION: u64 = 0x000f_ffff_ffff_ffff;
const ONE_BIT: u64 = 0x0010_0000_0000_0000;
const HALF_THE_BIAS: u64 = 0x1ff8_0000_0000_0000;

struct Turned {
    quarter: f64,
    rest: f64,
    tail: f64,
}

fn turned(angle: f64) -> Turned {
    let turns = floor(angle * FRAC_2_PI + 0.5);
    let near = angle - turns * HALF_PI_HIGH;
    let low = turns * HALF_PI_LOW;
    let rest = near - low;
    Turned {
        quarter: turns - 4.0 * floor(turns / 4.0),
        rest,
        tail: (near - rest) - low,
    }
}

fn sine_near_zero(turn: &Turned) -> f64 {
    let [one, two, three, four, five, six] = SINE;
    let square = turn.rest * turn.rest;
    let cube = square * turn.rest;
    let more = two + square * (three + square * (four + square * (five + square * six)));
    turn.rest - ((square * (0.5 * turn.tail - cube * more) - turn.tail) - cube * one)
}

fn cosine_near_zero(turn: &Turned) -> f64 {
    let [one, two, three, four, five, six] = COSINE;
    let square = turn.rest * turn.rest;
    let more = square
        * (one
            + square * (two + square * (three + square * (four + square * (five + square * six)))));
    let half = 0.5 * square;
    let whole = 1.0 - half;
    whole + (((1.0 - whole) - half) + (square * more - turn.rest * turn.tail))
}

#[must_use]
pub fn sin(angle: f64) -> f64 {
    let turn = turned(angle);
    if turn.quarter < 0.5 {
        sine_near_zero(&turn)
    } else if turn.quarter < 1.5 {
        cosine_near_zero(&turn)
    } else if turn.quarter < 2.5 {
        -sine_near_zero(&turn)
    } else {
        -cosine_near_zero(&turn)
    }
}

#[must_use]
pub fn cos(angle: f64) -> f64 {
    let turn = turned(angle);
    if turn.quarter < 0.5 {
        cosine_near_zero(&turn)
    } else if turn.quarter < 1.5 {
        -sine_near_zero(&turn)
    } else if turn.quarter < 2.5 {
        -cosine_near_zero(&turn)
    } else {
        sine_near_zero(&turn)
    }
}

#[must_use]
pub const fn floor(value: f64) -> f64 {
    let bits = value.to_bits();
    let exponent = (bits >> 52) & 0x7ff;
    if exponent >= 1075 {
        return value;
    }
    let cut = if exponent < 1023 {
        0.0
    } else {
        f64::from_bits(bits & !(FRACTION >> (exponent - 1023)))
    };
    if cut > value { cut - 1.0 } else { cut }
}

pub(crate) fn square_root(value: f64) -> f64 {
    if value <= 0.0 {
        return 0.0;
    }
    let guess = f64::from_bits((value.to_bits() >> 1) + HALF_THE_BIAS);
    (0..5).fold(guess, |root, _| f64::midpoint(root, value / root))
}

#[must_use]
pub fn hypot(x: f64, y: f64) -> f64 {
    square_root(x * x + y * y)
}

#[must_use]
pub fn lerp(from: f64, to: f64, share: f64) -> f64 {
    from + (to - from) * share
}

pub(crate) fn wrap_angle(radians: f64) -> f64 {
    radians - TAU * floor((radians + PI) / TAU)
}

#[must_use]
pub fn whole(value: f64) -> i32 {
    let bits = value.abs().to_bits();
    let exponent = bits >> 52;
    if exponent < 1023 {
        return 0;
    }
    let size = ((bits & FRACTION) | ONE_BIT)
        .checked_shr(u32::try_from(1075_u64.saturating_sub(exponent)).unwrap_or(0))
        .and_then(|size| i32::try_from(size).ok())
        .unwrap_or(i32::MAX);
    if value < 0.0 { -size } else { size }
}

pub(crate) fn narrow(value: f64) -> f32 {
    let bits = value.to_bits();
    let sign = (bits >> 63) << 31;
    let exponent = (bits >> 52) & 0x7ff;
    let size = if exponent <= 896 {
        0
    } else if exponent > 1150 {
        u64::from(f32::MAX.to_bits())
    } else {
        let near = ((exponent - 896) << 23) | ((bits & FRACTION) >> 29);
        let lost = bits & 0x1fff_ffff;
        near + u64::from(lost + (near & 1) > 0x1000_0000)
    };
    f32::from_bits(u32::try_from(sign | size).unwrap_or(0))
}

#[cfg(test)]
mod tests {
    use alloc::{format, string::String, vec::Vec};

    use super::{cos, floor, hypot, narrow, sin, whole};

    #[test]
    fn sine_and_cosine_give_the_values_of_the_browser() {
        let angles = [0.0, 0.5, 1.0, 2.0, 4.0, -3.0, 100.0];
        let shown: Vec<String> = angles
            .iter()
            .map(|angle| format!("{:.15} {:.15}", sin(*angle), cos(*angle)))
            .collect();
        assert_eq!(
            shown,
            [
                "0.000000000000000 1.000000000000000",
                "0.479425538604203 0.877582561890373",
                "0.841470984807897 0.540302305868140",
                "0.909297426825682 -0.416146836547142",
                "-0.756802495307928 -0.653643620863612",
                "-0.141120008059867 -0.989992496600445",
                "-0.506365641109759 0.862318872287684",
            ]
        );
    }

    #[test]
    fn numbers_get_smaller_without_a_cast() {
        assert_eq!(narrow(0.1).to_bits(), 0x3dcc_cccd);
        assert_eq!(narrow(-1234.5678).to_bits(), 0xc49a_522b);
        assert_eq!(narrow(16_777_217.0).to_bits(), 0x4b80_0000);
        assert_eq!(narrow(1e-60).to_bits(), 0);
        assert_eq!([whole(-7.9), whole(0.99), whole(2560.0)], [-7, 0, 2560]);
        assert_eq!(
            format!("{} {:.9}", hypot(3.0, 4.0), hypot(1.0, 1.0)),
            "5 1.414213562"
        );
        let floors = [2.5, -2.5, -0.2, 0.7, 1e18].map(|value| format!("{}", floor(value)));
        assert_eq!(floors, ["2", "-3", "-1", "0", "1000000000000000000"]);
    }
}
