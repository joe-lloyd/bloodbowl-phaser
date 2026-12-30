use alloc::rc::{Rc, Weak};
use core::cell::Cell;

use crate::{
    iso::{TILE_HEIGHT, TILE_WIDTH},
    show::{Motion, Show},
    stage::{Node, Pen, Point, Stage},
};

const GROUND_DEPTH: f64 = 60.0;
const ARROW_DEPTH: f64 = 49_000.0;
const ARROW_RISE: f64 = 88.0;
const ARROW_SIZE: f64 = 13.0;
const CORNER: f64 = 0.34;
const SLIDE_MS: f64 = 80.0;
const CASING: u32 = 0x0008_090b;
const POINTING: u32 = 0x00ff_e08a;
const CARRYING: u32 = 0x007c_f2a4;

#[derive(Clone, Copy)]
struct Slide {
    from: Point,
    to: Point,
    elapsed_ms: f64,
}

struct FrameState {
    stage: Stage,
    ground: Node,
    arrow: Node,
    slide: Cell<Option<Slide>>,
}

pub(super) struct Marker {
    show: Show,
    frame: Rc<FrameState>,
}

fn towards(from: Point, to: Point) -> Point {
    Point::new(
        from.x + (to.x - from.x) * CORNER,
        from.y + (to.y - from.y) * CORNER,
    )
}

fn draw_brackets(pen: &mut Pen, width: f64, color: u32) {
    let (half_width, half_height) = (TILE_WIDTH / 2.0, TILE_HEIGHT / 2.0);
    let brackets = [
        (
            Point::new(0.0, -half_height),
            Point::new(-half_width, 0.0),
            Point::new(half_width, 0.0),
        ),
        (
            Point::new(half_width, 0.0),
            Point::new(0.0, -half_height),
            Point::new(0.0, half_height),
        ),
        (
            Point::new(0.0, half_height),
            Point::new(half_width, 0.0),
            Point::new(-half_width, 0.0),
        ),
        (
            Point::new(-half_width, 0.0),
            Point::new(0.0, half_height),
            Point::new(0.0, -half_height),
        ),
    ];
    pen.line_style(width, color, 1.0);
    for (corner, before, after) in brackets {
        pen.begin_path();
        pen.move_to(towards(corner, before));
        pen.line_to(corner);
        pen.line_to(towards(corner, after));
        pen.stroke_path();
    }
}

fn draw_arrow(pen: &mut Pen, color: u32) {
    let top = -ARROW_RISE;
    pen.fill_style(color, 1.0);
    pen.line_style(4.0, CASING, 1.0);
    pen.begin_path();
    pen.move_to((-ARROW_SIZE, top));
    pen.line_to((ARROW_SIZE, top));
    pen.line_to((0.0, top + ARROW_SIZE * 1.2));
    pen.close_path();
    pen.stroke_path();
    pen.fill_path();
}

impl FrameState {
    fn new(stage: &Stage) -> Self {
        let ground = stage.graphics(stage.world());
        stage.set_depth(ground, GROUND_DEPTH);
        stage.set_name(ground, "pad_marker");
        stage.set_visible(ground, false);
        let arrow = stage.graphics(stage.world());
        stage.set_depth(arrow, ARROW_DEPTH);
        stage.set_name(arrow, "pad_marker");
        stage.set_visible(arrow, false);
        Self {
            stage: stage.clone(),
            ground,
            arrow,
            slide: Cell::default(),
        }
    }

    fn paint(&self, color: u32) {
        self.stage.draw(self.ground, |pen| {
            pen.clear();
            draw_brackets(pen, 9.0, CASING);
            draw_brackets(pen, 5.0, color);
        });
        self.stage.draw(self.arrow, |pen| {
            pen.clear();
            draw_arrow(pen, color);
        });
    }

    fn place(&self, at: Point) {
        self.stage.set_position(self.ground, at.x, at.y);
        self.stage.set_position(self.arrow, at.x, at.y);
        self.stage.set_visible(self.ground, true);
        self.stage.set_visible(self.arrow, true);
    }

    fn slide(&self, from: Point, to: Point) {
        self.slide.set(Some(Slide {
            from,
            to,
            elapsed_ms: 0.0,
        }));
    }

    fn stop(&self) {
        self.slide.set(None);
    }

    fn tick(&self, delta_ms: f64) -> Motion {
        let Some(mut slide) = self.slide.get() else {
            return Motion::Still;
        };
        slide.elapsed_ms += delta_ms;
        let remaining = (1.0 - slide.elapsed_ms / SLIDE_MS).max(0.0);
        let left = remaining * remaining;
        self.place(Point::new(
            slide.to.x + (slide.from.x - slide.to.x) * left,
            slide.to.y + (slide.from.y - slide.to.y) * left,
        ));
        if left == 0.0 {
            self.stop();
            Motion::Still
        } else {
            self.slide.set(Some(slide));
            Motion::Moving
        }
    }
}

impl Drop for FrameState {
    fn drop(&mut self) {
        self.stage.destroy(self.ground);
        self.stage.destroy(self.arrow);
    }
}

impl Marker {
    pub(super) fn new(show: &Show) -> Self {
        let frame = Rc::new(FrameState::new(show.stage()));
        frame.paint(POINTING);
        let weak: Weak<FrameState> = Rc::downgrade(&frame);
        show.each_frame(move |delta_ms| {
            weak.upgrade()
                .map_or(Motion::Still, |frame| frame.tick(delta_ms))
        });
        Self {
            show: show.clone(),
            frame,
        }
    }

    pub(super) fn show(&self, at: Point) {
        self.frame.stop();
        if self.show.device().has_reduced_motion
            || self.frame.stage.speed() == 0.0
            || !self.frame.stage.is_visible(self.frame.ground)
        {
            self.frame.place(at);
        } else {
            self.frame
                .slide(self.frame.stage.position(self.frame.ground), at);
        }
    }

    pub(super) fn hide(&self) {
        self.frame.stop();
        self.frame.stage.set_visible(self.frame.ground, false);
        self.frame.stage.set_visible(self.frame.arrow, false);
    }

    pub(super) fn set_carrying(&self, carrying: bool) {
        self.frame.paint(if carrying { CARRYING } else { POINTING });
    }
}
