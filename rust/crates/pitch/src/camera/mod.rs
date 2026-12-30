mod aim;
mod area;
mod close_up;
mod controller;
mod framing;
mod gestures;
mod input;
mod lens;
mod phone;
mod touch;

pub use controller::{CAMERA_INTRO_MS, CameraController, FIT_MS, MOVE_MS, TEAM_MS};
pub use gestures::Answer;
pub use touch::{TouchController, TouchTargets};

#[cfg(test)]
mod tests;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Reason {
    Hud,
    Resize,
}
