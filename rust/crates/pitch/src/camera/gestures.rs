use alloc::{boxed::Box, rc::Rc, vec::Vec};
use core::cell::RefCell;

use crate::{maths::hypot, show::Show, stage::Point, tasks::Task};

const TAP_SLOP_PX: f64 = 8.0;
const LONG_PRESS_MS: f64 = 450.0;
const DOUBLE_TAP_MS: f64 = 300.0;
const DOUBLE_TAP_SLOP_PX: f64 = 30.0;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Answer {
    Taken,
    Declined,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub(super) struct Pinch {
    pub(super) centre: Point,
    pub(super) factor: f64,
    pub(super) step: Point,
}

pub(super) trait GestureHandlers {
    fn tap(&self, at: Point);

    fn double_tap(&self, at: Point) -> Answer;

    fn long_press(&self, at: Point);

    fn drag_start(&self, from: Point) -> Answer;

    fn route_to(&self, at: Point);

    fn route_end(&self);

    fn pan(&self, step: Point);

    fn pinch(&self, pinch: &Pinch);
}

#[derive(Clone)]
enum Press {
    Pending { id: u32, start: Point, wait: Task },
    Held,
    Route { id: u32 },
    Pan { id: u32, last: Point },
    Pinch(Span),
    Spent,
}

#[derive(Clone, Copy)]
struct Span {
    ids: [u32; 2],
    distance: f64,
    centre: Point,
}

struct LastTap {
    at: Point,
    wait: Task,
}

pub(super) struct TouchGestures {
    show: Show,
    handlers: Box<dyn GestureHandlers>,
    fingers: RefCell<Vec<(u32, Point)>>,
    press: RefCell<Option<Press>>,
    last_tap: RefCell<Option<LastTap>>,
}

fn distance(one: Point, other: Point) -> f64 {
    hypot(one.x - other.x, one.y - other.y)
}

const fn middle(one: Point, other: Point) -> Point {
    Point::new(f64::midpoint(one.x, other.x), f64::midpoint(one.y, other.y))
}

const fn between(from: Point, to: Point) -> Point {
    Point::new(to.x - from.x, to.y - from.y)
}

impl TouchGestures {
    pub(super) fn new(show: &Show, handlers: impl GestureHandlers + 'static) -> Rc<Self> {
        Rc::new(Self {
            show: show.clone(),
            handlers: Box::new(handlers),
            fingers: RefCell::default(),
            press: RefCell::default(),
            last_tap: RefCell::default(),
        })
    }

    fn finger(&self, id: u32) -> Option<Point> {
        let fingers = self.fingers.borrow();
        let known = fingers.iter().find(|(known, _)| *known == id);
        known.map(|(_, at)| *at)
    }

    fn place(&self, id: u32, at: Point) {
        let mut fingers = self.fingers.borrow_mut();
        match fingers.iter_mut().find(|(known, _)| *known == id) {
            Some((_, place)) => *place = at,
            None => fingers.push((id, at)),
        }
    }

    pub(super) fn down(self: &Rc<Self>, id: u32, at: Point) {
        self.place(id, at);
        let count = self.fingers.borrow().len();
        if count == 1 {
            let this = Rc::clone(self);
            let wait = self.show.playback().spawn(async move {
                this.show.playback().clock().wait(LONG_PRESS_MS).await;
                this.press.replace(Some(Press::Held));
                this.handlers.long_press(at);
            });
            let start = at;
            self.press.replace(Some(Press::Pending { id, start, wait }));
        } else if count == 2 {
            self.begin_pinch(id, at);
        }
    }

    fn begin_pinch(&self, id: u32, at: Point) {
        self.end_single();
        let fingers = self.fingers.borrow();
        let other = fingers.iter().find(|(known, _)| *known != id);
        let span = other.map(|(other, point)| Span {
            ids: [*other, id],
            distance: distance(*point, at),
            centre: middle(*point, at),
        });
        self.press.replace(span.map(Press::Pinch));
    }

    fn move_pinch(&self, before: Span) {
        let [one, other] = before.ids.map(|id| self.finger(id));
        let Some((one, other)) = one.zip(other) else {
            return;
        };
        let (span, centre) = (distance(one, other), middle(one, other));
        let is_apart = before.distance > 0.0 && span > 0.0;
        self.press.replace(Some(Press::Pinch(Span {
            distance: span,
            centre,
            ..before
        })));
        self.handlers.pinch(&Pinch {
            centre,
            factor: if is_apart {
                span / before.distance
            } else {
                1.0
            },
            step: between(before.centre, centre),
        });
    }

    fn move_pending(&self, id: u32, start: Point) {
        let Some(at) = self.finger(id) else {
            return;
        };
        if distance(at, start) <= TAP_SLOP_PX {
            return;
        }
        self.stop_waiting();
        if self.handlers.drag_start(start) == Answer::Taken {
            self.press.replace(Some(Press::Route { id }));
            self.handlers.route_to(at);
        } else {
            self.move_pan(id, start);
        }
    }

    fn move_pan(&self, id: u32, last: Point) {
        if let Some(at) = self.finger(id) {
            self.press.replace(Some(Press::Pan { id, last: at }));
            self.handlers.pan(between(last, at));
        }
    }

    pub(super) fn move_to(&self, id: u32, at: Point) {
        if self.finger(id).is_none() {
            return;
        }
        self.place(id, at);
        let press = self.press.borrow().clone();
        match press {
            Some(Press::Pinch(span)) => self.move_pinch(span),
            Some(Press::Pending {
                id: held, start, ..
            }) if held == id => {
                self.move_pending(id, start);
            }
            Some(Press::Route { id: held }) if held == id => self.handlers.route_to(at),
            Some(Press::Pan { id: held, last }) if held == id => self.move_pan(id, last),
            Some(
                Press::Pending { .. }
                | Press::Route { .. }
                | Press::Pan { .. }
                | Press::Held
                | Press::Spent,
            )
            | None => {}
        }
    }

    pub(super) fn up(self: &Rc<Self>, id: u32) {
        if self.finger(id).is_none() {
            return;
        }
        let mut fingers = self.fingers.borrow_mut();
        fingers.retain(|(known, _)| *known != id);
        let next = (!fingers.is_empty()).then_some(Press::Spent);
        drop(fingers);
        match self.press.replace(next) {
            Some(Press::Pending {
                id: held,
                start,
                wait,
            }) if held == id => {
                wait.cancel();
                self.tap_at(start);
            }
            Some(Press::Route { id: held }) if held == id => self.handlers.route_end(),
            Some(
                Press::Pending { .. }
                | Press::Route { .. }
                | Press::Pan { .. }
                | Press::Pinch(_)
                | Press::Held
                | Press::Spent,
            )
            | None => {}
        }
    }

    fn remember_tap(self: &Rc<Self>, at: Point) {
        let this = Rc::clone(self);
        let wait = self.show.playback().spawn(async move {
            this.show.playback().clock().wait(DOUBLE_TAP_MS).await;
            this.last_tap.take();
        });
        self.last_tap.replace(Some(LastTap { at, wait }));
    }

    fn tap_at(self: &Rc<Self>, at: Point) {
        let last = self.last_tap.take();
        if let Some(last) = &last {
            last.wait.cancel();
        }
        let is_double = last.is_some_and(|last| distance(at, last.at) <= DOUBLE_TAP_SLOP_PX);
        if !is_double {
            self.remember_tap(at);
        } else if self.handlers.double_tap(at) == Answer::Taken {
            return;
        }
        self.handlers.tap(at);
    }

    fn stop_waiting(&self) {
        if let Some(Press::Pending { wait, .. }) = &*self.press.borrow() {
            wait.cancel();
        }
    }

    fn end_single(&self) {
        self.stop_waiting();
        if matches!(*self.press.borrow(), Some(Press::Route { .. })) {
            self.handlers.route_end();
        }
    }
}
