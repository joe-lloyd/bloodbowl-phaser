use super::clips::{Clip, Gait, once};

pub(super) const WHO: &str = "ref";
pub(super) const RUN: Gait = Gait {
    name: "run",
    frames: 10,
    stride: 105.0,
};
pub(super) const WHISTLE: Clip = once("whistle", 63, 50.0);
pub(super) const LISTEN: Clip = once("listen", 32, 50.0);
pub(super) const RELENT: Clip = once("relent", 43, 50.0);
pub(super) const AGAIN: Clip = once("again", 27, 50.0);
pub(super) const POCKET: Clip = once("pocket", 64, 60.0);
pub(super) const INSULTED: Clip = once("insulted", 24, 50.0);
pub(super) const PUNCH: Clip = once("punch", 17, 50.0);
pub(super) const TURN: Clip = once("turn", 17, 50.0);
pub(super) const DUST: Clip = once("dust", 22, 50.0);
#[cfg(test)]
pub(super) const ALL: [Clip; 9] = [
    WHISTLE, LISTEN, RELENT, AGAIN, POCKET, INSULTED, PUNCH, TURN, DUST,
];
