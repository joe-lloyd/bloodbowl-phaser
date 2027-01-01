#![no_std]

extern crate alloc;

pub mod art;
pub mod ball;
pub mod board;
pub mod board_input;
pub mod callouts;
pub mod camera;
mod crowd;
pub mod dugouts;
pub mod figures;
pub mod freeze;
pub mod ground;
pub mod headless;
pub mod interaction;
pub mod iso;
pub mod match_camera;
pub mod maths;
mod opponent;
mod pad;
pub mod phases;
pub mod playback;
pub mod players;
mod referee;
pub mod show;
pub mod stage;
pub mod tasks;
pub mod tray;
pub mod walls;

#[cfg(test)]
mod rig;
