use crate::{square::Square, state::player::Player};

pub use crate::rules::marking::count_marking as count_marking_opponents;

#[derive(Clone, Copy)]
pub struct CalculateModifiersArgs<'a> {
    pub position: Square,
    pub opponents: &'a [&'a Player],
    pub is_bounce: bool,
    pub is_throw_in: bool,
}

#[must_use]
pub fn calculate_modifiers(args: CalculateModifiersArgs) -> i32 {
    let CalculateModifiersArgs {
        position,
        opponents,
        is_bounce,
        is_throw_in,
    } = args;
    -i32::from(is_bounce || is_throw_in) - count_marking_opponents(position, opponents)
}
