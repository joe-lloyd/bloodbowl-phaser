use crate::{skill::Skill, state::player::Player};

pub const STAND_UP_TARGET: i32 = 4;

#[must_use]
pub fn rush_allowance(player: &Player) -> i32 {
    if player.has(Skill::Sprint) { 3 } else { 2 }
}

#[must_use]
pub fn move_allowance(player: &Player) -> i32 {
    i32::from(player.stats.ma) + rush_allowance(player)
}

#[must_use]
pub fn stand_up_cost(player: &Player) -> i32 {
    if player.has(Skill::JumpUp) {
        0
    } else {
        i32::from(player.stats.ma).min(3)
    }
}
