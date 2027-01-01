use super::clips::{Clip, once, round};

pub(super) const WHO: &str = "coach";
pub(super) const COMES: Clip = round("in", 10, 60.0);
pub(super) const GOES: Clip = round("out", 10, 60.0);
pub(super) const ARGUE: Clip = once("argue", 33, 50.0);
pub(super) const DESPAIR: Clip = once("despair", 35, 50.0);
pub(super) const OFFER: Clip = once("offer", 33, 50.0);
pub(super) const GAVE: Clip = once("gave", 5, 50.0);
pub(super) const CHEER: Clip = round("cheer", 21, 1000.0 / 15.0);
pub(super) const FALL: Clip = once("fall", 16, 1000.0 / 15.0);
pub(super) const DRAGGED: Clip = round("dragged", 4, 90.0);
#[cfg(test)]
pub(super) const ALL: [Clip; 9] = [
    COMES, GOES, ARGUE, DESPAIR, OFFER, GAVE, CHEER, FALL, DRAGGED,
];
