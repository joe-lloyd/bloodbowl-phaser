pub use crate::validators::foul_validator::analyze_foul;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ArgueTheCall {
    Stay,
    Swayed,
}

#[must_use]
pub const fn resolve_argue_the_call(roll: i32) -> ArgueTheCall {
    if roll >= 5 {
        ArgueTheCall::Swayed
    } else {
        ArgueTheCall::Stay
    }
}
