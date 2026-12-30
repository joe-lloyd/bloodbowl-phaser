use alloc::rc::Rc;
use core::cell::Cell;

use super::controller::CameraController;
use crate::{
    maths::hypot,
    show::{Motion, Show},
    stage::{Contact, ContactKind, Point, Pointer},
};

const KEY_PAN_PX_PER_S: f64 = 900.0;
const ZOOM_PER_PIXEL: f64 = 0.001;
const WHEEL_STEP_MAX: f64 = 200.0;
const RIGHT_OR_MIDDLE: u16 = 2 | 4;
const SERIES: [f64; 9] = [9.0, 8.0, 7.0, 6.0, 5.0, 4.0, 3.0, 2.0, 1.0];

const WHOLE_PITCH: [&str; 2] = ["0", "1"];
const WHOLE_PITCH_MS: f64 = 600.0;

const LEFT: [&str; 2] = ["a", "arrowleft"];
const RIGHT: [&str; 2] = ["d", "arrowright"];
const UP: [&str; 2] = ["w", "arrowup"];
const DOWN: [&str; 2] = ["s", "arrowdown"];

pub(super) fn zoom_factor(turn: f64) -> f64 {
    let power = -turn.clamp(-WHEEL_STEP_MAX, WHEEL_STEP_MAX) * ZOOM_PER_PIXEL;
    SERIES
        .iter()
        .fold(1.0, |sum, place| 1.0 + power / place * sum)
}

fn pressed(show: &Show, keys: [&str; 2]) -> f64 {
    let is_held = keys.iter().any(|key| show.is_held(key));
    f64::from(u8::from(is_held))
}

fn pan_with_keys(show: &Show, camera: &CameraController, delta: f64) -> Motion {
    let across = pressed(show, RIGHT) - pressed(show, LEFT);
    let down = pressed(show, DOWN) - pressed(show, UP);
    let length = hypot(across, down);
    if length <= 0.0 {
        return Motion::Still;
    }
    let step = KEY_PAN_PX_PER_S * delta / 1000.0 / length;
    camera.pan_by(Point::new(-across * step, -down * step));
    Motion::Moving
}

fn drag(show: &Show, camera: &CameraController, pointer: &Pointer) {
    if pointer.buttons & RIGHT_OR_MIDDLE == 0 {
        return;
    }
    let ratio = show.device().pixel_ratio;
    camera.pan_by(Point::new(
        (pointer.at.x - pointer.previous.x) / ratio,
        (pointer.at.y - pointer.previous.y) / ratio,
    ));
}

fn steer(show: &Show, camera: &CameraController, contact: &Contact) {
    if contact.node.is_some() {
        return;
    }
    let (at, ratio) = (contact.pointer.at, show.device().pixel_ratio);
    match contact.kind {
        ContactKind::Wheel(turn) => {
            camera.zoom_at(Point::new(at.x / ratio, at.y / ratio), zoom_factor(turn.y));
        }
        ContactKind::Move => drag(show, camera, &contact.pointer),
        ContactKind::Over
        | ContactKind::Out
        | ContactKind::Down
        | ContactKind::Up
        | ContactKind::Leave
        | ContactKind::DragStart
        | ContactKind::Drag(_)
        | ContactKind::DragEnd => {}
    }
}

impl CameraController {
    pub(super) fn bind_input(self: &Rc<Self>) {
        let show = &self.show;
        let (hands, this) = (show.clone(), Rc::clone(self));
        show.on_contact(move |contact| steer(&hands, &this, contact));
        let this = Rc::clone(self);
        show.on_key(move |key| {
            if WHOLE_PITCH.contains(&key) {
                this.reset(WHOLE_PITCH_MS);
            }
        });
        let (keys, this) = (show.clone(), Rc::clone(self));
        let last = Cell::new(0.0);
        show.each_frame(move |_| {
            this.notice_size();
            let now = keys.playback().clock().now();
            pan_with_keys(&keys, &this, now - last.replace(now))
        });
    }
}
