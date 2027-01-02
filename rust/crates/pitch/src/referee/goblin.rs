use super::clips::Gait;

pub(super) const WHO: &str = "goblin";
pub(super) const DASH: Gait = Gait {
    name: "dash",
    frames: 10,
    stride: 90.0,
};
pub(super) const CROUCH: Gait = Gait {
    name: "crouch",
    frames: 1,
    stride: 1.0,
};
pub(super) const DRAG: Gait = Gait {
    name: "drag",
    frames: 10,
    stride: 70.0,
};
