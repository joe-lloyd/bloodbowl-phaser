use core::f64::consts::{FRAC_PI_2, PI};

use crate::maths::{cos, sin};

const OVERSHOOT: f64 = 1.701_58;

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum Ease {
    #[default]
    Linear,
    SineOut,
    SineInOut,
    QuadIn,
    QuadOut,
    QuadInOut,
    CubicOut,
    CubicInOut,
    BackOut,
}

fn in_and_out(share: f64, ease_in: fn(f64) -> f64) -> f64 {
    if share < 0.5 {
        ease_in(2.0 * share) / 2.0
    } else {
        1.0 - ease_in(2.0 - 2.0 * share) / 2.0
    }
}

impl Ease {
    pub(super) fn at(self, share: f64) -> f64 {
        let left = share - 1.0;
        match self {
            Self::Linear => share,
            Self::SineOut => sin(share * FRAC_PI_2),
            Self::SineInOut => 0.5 * (1.0 - cos(PI * share)),
            Self::QuadIn => share * share,
            Self::QuadOut => share * (2.0 - share),
            Self::QuadInOut => in_and_out(share, |half| half * half),
            Self::CubicOut => left * left * left + 1.0,
            Self::CubicInOut => in_and_out(share, |half| half * half * half),
            Self::BackOut => left * left * ((OVERSHOOT + 1.0) * left + OVERSHOOT) + 1.0,
        }
    }
}

#[cfg(test)]
mod tests {
    use alloc::{format, string::String, vec::Vec};

    use super::Ease;

    fn curve(ease: Ease) -> Vec<String> {
        [0.0, 0.25, 0.5, 0.75, 1.0]
            .into_iter()
            .map(|share| format!("{:.6}", ease.at(share)))
            .collect()
    }

    #[test]
    fn eases_follow_the_formulas_of_phaser() {
        let cases = [
            (
                Ease::Linear,
                ["0.000000", "0.250000", "0.500000", "0.750000", "1.000000"],
            ),
            (
                Ease::SineOut,
                ["0.000000", "0.382683", "0.707107", "0.923880", "1.000000"],
            ),
            (
                Ease::SineInOut,
                ["0.000000", "0.146447", "0.500000", "0.853553", "1.000000"],
            ),
            (
                Ease::QuadIn,
                ["0.000000", "0.062500", "0.250000", "0.562500", "1.000000"],
            ),
            (
                Ease::QuadOut,
                ["0.000000", "0.437500", "0.750000", "0.937500", "1.000000"],
            ),
            (
                Ease::QuadInOut,
                ["0.000000", "0.125000", "0.500000", "0.875000", "1.000000"],
            ),
            (
                Ease::CubicOut,
                ["0.000000", "0.578125", "0.875000", "0.984375", "1.000000"],
            ),
            (
                Ease::CubicInOut,
                ["0.000000", "0.062500", "0.500000", "0.937500", "1.000000"],
            ),
            (
                Ease::BackOut,
                ["0.000000", "0.817410", "1.087697", "1.064137", "1.000000"],
            ),
        ];
        for (ease, expected) in cases {
            assert_eq!(curve(ease), expected, "{ease:?}");
        }
    }
}
