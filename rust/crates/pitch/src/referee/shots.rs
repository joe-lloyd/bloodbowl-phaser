use alloc::{rc::Rc, vec::Vec};
use core::cell::Cell;

use domain::square::Square;

use super::{route::Route, spots::Spots};
use crate::{
    camera::CameraController,
    stage::{Node, Point},
};

const MOVE_MS: f64 = 500.0;

pub(super) struct Shots {
    camera: Rc<CameraController>,
    points: [Point; 3],
    squares: [Square; 3],
    is_held: Cell<bool>,
}

impl Shots {
    pub(super) fn of(camera: &Rc<CameraController>, spots: &Spots) -> Self {
        Self {
            camera: Rc::clone(camera),
            points: spots.points(),
            squares: spots.squares(),
            is_held: Cell::default(),
        }
    }

    pub(super) fn close(&self) {
        self.let_go();
        let is_close_up = self.camera.close_up(&self.squares, MOVE_MS);
        self.is_held.set(is_close_up);
    }

    pub(super) fn medium(&self, route: &Route) {
        self.let_go();
        let ends = [route.start(), route.end()];
        let points: Vec<Point> = self.points.into_iter().chain(ends).collect();
        let is_medium = self.camera.medium_shot(&points, MOVE_MS);
        self.is_held.set(is_medium);
    }

    pub(super) fn follow(&self, body: Node) {
        if self.let_go() {
            self.camera.follow(body);
        }
    }

    pub(super) fn let_go(&self) -> bool {
        let was_held = self.is_held.replace(false);
        if was_held {
            self.camera.let_go_of_zoom();
        }
        was_held
    }

    pub(super) fn step_back(&self) {
        if self.let_go() {
            self.camera.fit_squares(&self.squares, MOVE_MS);
        }
    }
}
