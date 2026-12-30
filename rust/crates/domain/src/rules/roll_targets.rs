pub use crate::rolls::required_roll;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum AccuracyRoll {
    Pass,
    Throw,
}

#[must_use]
pub const fn fumbles(roll: i32, modifier: i32, kind: AccuracyRoll) -> bool {
    let least = match kind {
        AccuracyRoll::Pass => 1,
        AccuracyRoll::Throw => 2,
    };
    roll == 1 || (roll != 6 && roll.saturating_add(modifier) < least)
}
