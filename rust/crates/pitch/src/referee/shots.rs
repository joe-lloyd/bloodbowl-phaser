use alloc::{rc::Rc, vec::Vec};
use core::cell::Cell;

use domain::square::Square;

use super::{route::Route, spots::Spots};
use crate::{camera::CameraController, stage::Point};

const MOVE_MS: f64 = 500.0;

pub(super) struct Shots {
    camera: Rc<CameraController>,
    points: [Point; 3],
    squares: [Square; 3],
    is_close_up: Cell<bool>,
}

impl Shots {
    pub(super) fn of(camera: &Rc<CameraController>, spots: &Spots) -> Self {
        Self {
            camera: Rc::clone(camera),
            points: spots.points(),
            squares: spots.squares(),
            is_close_up: Cell::default(),
        }
    }

    pub(super) fn close(&self) {
        self.let_go();
        let is_close_up = self.camera.close_up(&self.squares, MOVE_MS);
        self.is_close_up.set(is_close_up);
    }

    pub(super) fn wide(&self, routes: &[&Route]) {
        self.let_go();
        let ends = routes.iter().flat_map(|route| [route.start(), route.end()]);
        let points: Vec<Point> = self.points.into_iter().chain(ends).collect();
        self.camera.wide_shot(&points, MOVE_MS);
    }

    pub(super) fn let_go(&self) -> bool {
        let was_close_up = self.is_close_up.replace(false);
        if was_close_up {
            self.camera.let_go_of_zoom();
        }
        was_close_up
    }

    pub(super) fn step_back(&self) {
        if self.let_go() {
            self.camera.fit_squares(&self.squares, MOVE_MS);
        }
    }
}
