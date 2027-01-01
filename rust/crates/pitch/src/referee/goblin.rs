use super::clips::{Clip, once, round};

pub(super) const WHO: &str = "goblin";
pub(super) const DASH: Clip = round("dash", 10, 50.0);
pub(super) const CROUCH: Clip = once("crouch", 1, 550.0);
pub(super) const DRAG: Clip = round("drag", 10, 1000.0 / 17.0);
#[cfg(test)]
pub(super) const ALL: [Clip; 3] = [DASH, CROUCH, DRAG];
