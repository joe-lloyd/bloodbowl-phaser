use alloc::vec::Vec;
use core::cell::{Cell, RefCell};

use domain::{
    events::{Anchor, Event, PreviewLine, TargetRollPreview},
    json::Json,
    square::Square,
};

use crate::{iso::grid_to_pixel, show::Show, stage::Point};

#[derive(Clone, Debug, PartialEq)]
pub(super) struct TargetLines {
    pub(super) square: Square,
    pub(super) lines: Vec<PreviewLine>,
    pub(super) is_dangerous: bool,
}

#[derive(Default)]
pub(super) struct TargetPreview {
    shown: RefCell<Option<TargetLines>>,
    anchor: Cell<Option<Point>>,
}

fn anchor_of(show: &Show, square: Square) -> Point {
    let (at, size) = (grid_to_pixel(square), show.stage().size());
    let camera = show.stage().camera();
    let (view, zoom) = (camera.world_view(), camera.zoom());
    Point::new(
        (at.x - view.x) * zoom / size.width,
        (at.y - view.y) * zoom / size.height,
    )
}

impl TargetPreview {
    pub(super) fn is_shown(&self) -> bool {
        self.shown.borrow().is_some()
    }

    pub(super) fn clear(&self) {
        self.shown.take();
        self.anchor.take();
    }

    pub(super) fn show(&self, lines: Option<TargetLines>) {
        self.shown.replace(lines);
    }

    pub(super) fn publish(&self, show: &Show) {
        let Some(TargetLines {
            square,
            lines,
            is_dangerous,
        }) = self.shown.borrow().clone()
        else {
            return;
        };
        let at = anchor_of(show, square);
        if self.anchor.replace(Some(at)) == Some(at) {
            return;
        }
        let anchor = Anchor {
            x: Json::Real(at.x),
            y: Json::Real(at.y),
        };
        show.tell(&Event::TargetRollPreview(Some(TargetRollPreview {
            square,
            lines,
            danger: is_dangerous,
            anchor,
        })));
    }
}
