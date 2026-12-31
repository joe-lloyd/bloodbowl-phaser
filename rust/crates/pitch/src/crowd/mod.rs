mod acts;
mod cast;
mod gang;
mod hands;
mod side;
mod thrower;
mod throwers;
mod thugs;

use alloc::rc::Rc;

use crate::{ball::Ball, camera::CameraController, players::Players};
pub(crate) use gang::CrowdGang;
use throwers::CrowdThrowers;

pub(crate) fn install(players: &Rc<Players>, ball: &Rc<Ball>, camera: &Rc<CameraController>) {
    CrowdGang::install(players, ball, camera);
    CrowdThrowers::install(&players.show, ball, camera);
}

#[cfg(test)]
mod tests;
