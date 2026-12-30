use alloc::vec::Vec;

use crate::{
    commands::MoveStep, rules::pitch_squares::barricade_between, square::Square, variants::Format,
};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Crossing {
    Safe,
    Reckless,
}

pub const SAFE_CROSSING_EXTRA: i32 = 2;

pub const RECKLESS_CROSSING_TARGET: i32 = 2;

#[derive(Clone, Copy, Debug)]
pub struct CrossingAtArgs<'a> {
    pub from: Square,
    pub step: &'a MoveStep,
    pub used: i32,
    pub ma: i32,
}

#[must_use]
pub fn step_square(step: &MoveStep) -> Square {
    Square::of(step.x, step.y)
}

#[must_use]
pub fn crossing_at(format: &Format, args: CrossingAtArgs) -> Option<Crossing> {
    let CrossingAtArgs {
        from,
        step,
        used,
        ma,
    } = args;
    if !barricade_between(format, from, step_square(step)) {
        return None;
    }
    let is_affordable = used + 1 + SAFE_CROSSING_EXTRA <= ma;
    Some(if is_affordable && step.reckless != Some(true) {
        Crossing::Safe
    } else {
        Crossing::Reckless
    })
}

#[must_use]
pub const fn step_cost(crossing: Option<Crossing>) -> i32 {
    match crossing {
        Some(Crossing::Safe) => SAFE_CROSSING_EXTRA.saturating_add(1),
        Some(Crossing::Reckless) | None => 1,
    }
}

#[derive(Clone, Copy, Debug)]
pub struct PlanCrossingsArgs<'a> {
    pub start: Square,
    pub path: &'a [Square],
    pub used: i32,
    pub ma: i32,
}

#[must_use]
pub fn plan_crossings(format: &Format, args: PlanCrossingsArgs) -> Vec<MoveStep> {
    let PlanCrossingsArgs {
        start,
        path,
        used,
        ma,
    } = args;
    let mut spent = used;
    let mut from = start;
    let after = (0..i32::try_from(path.len()).unwrap_or(i32::MAX)).rev();
    path.iter()
        .zip(after)
        .map(|(&square, after)| {
            let is_safe = spent + 1 + SAFE_CROSSING_EXTRA + after <= ma;
            let is_crossing = barricade_between(format, from, square);
            from = square;
            spent += step_cost((is_crossing && is_safe).then_some(Crossing::Safe));
            MoveStep {
                x: square.column(),
                y: square.row(),
                reckless: (is_crossing && !is_safe).then_some(true),
            }
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use alloc::vec::Vec;

    use super::{Crossing, CrossingAtArgs, PlanCrossingsArgs, crossing_at, plan_crossings};
    use crate::{
        commands::MoveStep,
        square::Square,
        state::words::{MatchType, Venue},
        variants::Format,
    };

    fn street() -> Format {
        Format::of(Some(MatchType::GutterBowl), Some(Venue::GutterStreet))
    }

    #[test]
    fn a_safe_crossing_costs_two_more_squares() {
        let table = [
            ((12, 1), None, 3, Some(Crossing::Safe)),
            ((12, 1), None, 4, Some(Crossing::Reckless)),
            ((12, 1), Some(true), 3, Some(Crossing::Reckless)),
            ((11, 1), None, 3, None),
        ];
        for ((x, y), reckless, used, expected) in table {
            let args = CrossingAtArgs {
                from: Square::new(11, 2),
                step: &MoveStep { x, y, reckless },
                used,
                ma: 6,
            };
            assert_eq!(crossing_at(&street(), args), expected, "{x}, {y} {used}");
        }
    }

    #[test]
    fn a_path_crosses_safely_when_the_rest_still_fits() {
        let table = [
            (6, [None, None, None]),
            (5, [None, None, None]),
            (4, [None, Some(true), None]),
        ];
        for (ma, expected) in table {
            let path = [(11, 1), (12, 1), (13, 1)].map(|(x, y)| Square::new(x, y));
            let args = PlanCrossingsArgs {
                start: Square::new(10, 1),
                path: &path,
                used: 0,
                ma,
            };
            let steps: Vec<Option<bool>> = plan_crossings(&street(), args)
                .into_iter()
                .map(|step| step.reckless)
                .collect();
            assert_eq!(steps, expected, "with {ma} squares");
        }
    }
}
