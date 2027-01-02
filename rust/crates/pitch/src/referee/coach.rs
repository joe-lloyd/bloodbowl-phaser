use super::clips::{Clip, Gait, once, round};

pub(super) const WHO: &str = "coach";
pub(super) const RUN: Gait = Gait {
    name: "run",
    frames: 10,
    stride: 115.0,
};
pub(super) const DRAGGED: Gait = Gait {
    name: "dragged",
    frames: 4,
    stride: 110.0,
};
pub(super) const ARGUE: Clip = once("argue", 33, 50.0);
pub(super) const DESPAIR: Clip = once("despair", 35, 50.0);
pub(super) const OFFER: Clip = once("offer", 33, 50.0);
pub(super) const GAVE: Clip = once("gave", 5, 50.0);
pub(super) const CHEER: Clip = round("cheer", 21, 1000.0 / 15.0);
pub(super) const FALL: Clip = once("fall", 16, 1000.0 / 15.0);
#[cfg(test)]
pub(super) const ALL: [Clip; 6] = [ARGUE, DESPAIR, OFFER, GAVE, CHEER, FALL];
