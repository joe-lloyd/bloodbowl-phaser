use alloc::{boxed::Box, rc::Rc};
use core::cell::RefCell;

use super::{
    controller::{BACKGROUND, CameraController},
    gestures::{Answer, GestureHandlers, Pinch, TouchGestures},
};
use crate::{
    show::{Loupe, Show},
    stage::{Camera, Contact, ContactKind, Point, Rect, Size},
};

const LOUPE_PX: f64 = 116.0;
const LOUPE_LIFT_PX: f64 = 110.0;
const LOUPE_ZOOM: f64 = 1.9;
const LOUPE_MIN_ZOOM: f64 = 1.6;
const BUZZ_MS: u32 = 15;

pub trait TouchTargets {
    fn tap(&self, at: Point);

    fn fit_all(&self, at: Point) -> Answer;

    fn show_card(&self, at: Point) -> Answer;

    fn start_route(&self, at: Point) -> Answer;

    fn route_to(&self, at: Point);
}

struct Touch {
    show: Show,
    camera: Rc<CameraController>,
    targets: Box<dyn TouchTargets>,
    loupe: RefCell<Option<Camera>>,
}

impl Touch {
    fn world(&self, at: Point) -> Point {
        let ratio = self.show.device().pixel_ratio;
        let on_canvas = Point::new(at.x * ratio, at.y * ratio);
        self.show.stage().camera().world_point(on_canvas)
    }

    fn open_loupe(&self) -> Camera {
        let known = self.loupe.borrow().clone();
        known.unwrap_or_else(|| {
            let loupe = self.show.stage().add_camera(Rect::default());
            loupe.set_background(BACKGROUND);
            self.loupe.replace(Some(loupe.clone()));
            loupe
        })
    }

    fn show_loupe(&self, finger: Point, world: Point) {
        let (stage, ratio) = (self.show.stage(), self.show.device().pixel_ratio);
        let furthest = stage.size().width / ratio - LOUPE_PX;
        let left = (finger.x - LOUPE_PX / 2.0).min(furthest).max(0.0);
        let above = finger.y - LOUPE_LIFT_PX - LOUPE_PX / 2.0;
        let top = if above >= 0.0 {
            above
        } else {
            finger.y + LOUPE_LIFT_PX - LOUPE_PX / 2.0
        };
        let loupe = self.open_loupe();
        loupe.set_visible(true);
        loupe.set_view(Rect::new(
            Point::new(left * ratio, top * ratio),
            Size::new(LOUPE_PX * ratio, LOUPE_PX * ratio),
        ));
        loupe.set_zoom((stage.camera().zoom() * LOUPE_ZOOM).max(LOUPE_MIN_ZOOM * ratio));
        loupe.centre_on(world);
        self.frame_loupe(Some(Loupe {
            corner: Point::new(left, top),
            size: LOUPE_PX,
        }));
    }

    fn hide_loupe(&self) {
        if let Some(loupe) = &*self.loupe.borrow() {
            loupe.set_visible(false);
        }
        self.frame_loupe(None);
    }

    fn frame_loupe(&self, loupe: Option<Loupe>) {
        if let Some(surround) = self.show.surround() {
            surround.frame_loupe(loupe);
        }
    }
}

impl GestureHandlers for Touch {
    fn tap(&self, at: Point) {
        self.targets.tap(self.world(at));
    }

    fn double_tap(&self, at: Point) -> Answer {
        self.targets.fit_all(self.world(at))
    }

    fn long_press(&self, at: Point) {
        let answer = self.targets.show_card(self.world(at));
        if let Some(surround) = self.show.surround().filter(|_| answer == Answer::Taken) {
            surround.buzz(BUZZ_MS);
        }
    }

    fn drag_start(&self, from: Point) -> Answer {
        self.targets.start_route(self.world(from))
    }

    fn route_to(&self, at: Point) {
        let world = self.world(at);
        self.targets.route_to(world);
        self.show_loupe(at, world);
    }

    fn route_end(&self) {
        self.hide_loupe();
    }

    fn pan(&self, step: Point) {
        self.camera.pan_by(step);
    }

    fn pinch(&self, pinch: &Pinch) {
        let Pinch {
            centre,
            factor,
            step,
        } = *pinch;
        let from = Point::new(centre.x - step.x, centre.y - step.y);
        self.camera.pinch(from, step, factor);
    }
}

pub struct TouchController {
    show: Show,
    gestures: Rc<TouchGestures>,
}

impl TouchController {
    pub fn install(
        show: &Show,
        camera: &Rc<CameraController>,
        targets: impl TouchTargets + 'static,
    ) {
        let touch = Touch {
            show: show.clone(),
            camera: Rc::clone(camera),
            targets: Box::new(targets),
            loupe: RefCell::default(),
        };
        let controller = Self {
            show: show.clone(),
            gestures: TouchGestures::new(show, touch),
        };
        show.on_contact(move |contact| controller.answer(contact));
    }

    fn answer(&self, contact: &Contact) {
        let pointer = &contact.pointer;
        if contact.node.is_some() || !pointer.is_touch {
            return;
        }
        let ratio = self.show.device().pixel_ratio;
        let at = Point::new(pointer.at.x / ratio, pointer.at.y / ratio);
        match contact.kind {
            ContactKind::Down => {
                let stage = self.show.stage();
                let touched = stage.hit_test(pointer.at);
                if !touched.is_some_and(|node| stage.is_draggable(node)) {
                    self.gestures.down(pointer.id, at);
                }
            }
            ContactKind::Move => self.gestures.move_to(pointer.id, at),
            ContactKind::Up => self.gestures.up(pointer.id),
            ContactKind::Over
            | ContactKind::Out
            | ContactKind::Wheel(_)
            | ContactKind::Leave
            | ContactKind::DragStart
            | ContactKind::Drag(_)
            | ContactKind::DragEnd => {}
        }
    }
}
