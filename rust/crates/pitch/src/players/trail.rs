use alloc::vec::Vec;
use core::cell::{Cell, RefCell};

use crate::{
    maths::hypot,
    show::{Motion, Show},
    stage::{Node, Pen, Point},
};

const TRAIL_DEPTH: f64 = 4000.0;
const TAIL_COLOR: u32 = 0x00ed_cd8f;
const POINT_SPACING: f64 = 9.0;
const BALL_CLEARANCE: f64 = 9.0;
const LIFETIME_MS: f64 = 420.0;
const FADING: f64 = 0.4;

#[derive(Clone, Copy)]
struct TrailPoint {
    at: Point,
    born: f64,
}

pub struct BallTrail {
    show: Show,
    graphics: Node,
    flights: RefCell<Vec<Vec<TrailPoint>>>,
    ball_at: Cell<Option<Point>>,
    lifetime: Cell<f64>,
}

fn opacity(point: TrailPoint, now: f64, lifetime: f64) -> f64 {
    ((lifetime - (now - point.born)) / (lifetime * FADING)).clamp(0.0, 1.0)
}

fn touches_ball((from, to): (Point, Point), ball: Point) -> bool {
    let (dx, dy) = (to.x - from.x, to.y - from.y);
    let along = (ball.x - from.x) * dx + (ball.y - from.y) * dy;
    let share = (along / (dx * dx + dy * dy)).clamp(0.0, 1.0);
    hypot(from.x + share * dx - ball.x, from.y + share * dy - ball.y) < BALL_CLEARANCE
}

impl BallTrail {
    #[must_use]
    pub fn new(show: &Show) -> Self {
        let stage = show.stage();
        let graphics = stage.graphics(stage.world());
        stage.set_depth(graphics, TRAIL_DEPTH);
        Self {
            show: show.clone(),
            graphics,
            flights: RefCell::default(),
            ball_at: Cell::default(),
            lifetime: Cell::new(LIFETIME_MS),
        }
    }

    pub fn destroy(&self) {
        self.show.stage().destroy(self.graphics);
    }

    fn point(&self, at: Point) -> TrailPoint {
        TrailPoint {
            at,
            born: self.show.stage().now(),
        }
    }

    pub fn set_lifetime(&self, lifetime: f64) {
        self.lifetime.set(lifetime);
    }

    pub fn start_flight(&self, at: Point) {
        let flight = Vec::from([self.point(at)]);
        self.flights.borrow_mut().push(flight);
        self.ball_at.set(Some(at));
        self.draw();
    }

    pub fn add_point(&self, at: Point) {
        let point = self.point(at);
        if let Some(flight) = self.flights.borrow_mut().last_mut() {
            self.ball_at.set(Some(at));
            let is_far =
                |last: &TrailPoint| hypot(at.x - last.at.x, at.y - last.at.y) >= POINT_SPACING;
            if flight.last().is_none_or(is_far) {
                flight.push(point);
            }
        }
        self.draw();
    }

    pub fn end_flight(&self) {
        self.ball_at.set(None);
        self.draw();
    }

    pub fn tick(&self) -> Motion {
        if self.flights.borrow().is_empty() {
            return Motion::Still;
        }
        let now = self.show.stage().now();
        let mut flights = self.flights.borrow_mut();
        let current = self.ball_at.get().and_then(|_| flights.pop());
        flights.retain(|flight| {
            flight
                .iter()
                .any(|point| opacity(*point, now, self.lifetime.get()) > 0.0)
        });
        flights.extend(current);
        drop(flights);
        self.draw();
        Motion::Moving
    }

    fn draw(&self) {
        let now = self.show.stage().now();
        self.show.stage().draw(self.graphics, |pen| {
            pen.clear();
            for flight in self.flights.borrow().iter() {
                for pair in flight.array_windows() {
                    self.draw_segment(pen, pair, now);
                }
            }
        });
    }

    fn draw_segment(&self, pen: &mut Pen, [from, to]: &[TrailPoint; 2], now: f64) {
        let opacity = opacity(*to, now, self.lifetime.get());
        let ball = self.ball_at.get();
        if opacity == 0.0 || ball.is_some_and(|ball| touches_ball((from.at, to.at), ball)) {
            return;
        }
        pen.line_style((opacity * 4.0).max(0.6), TAIL_COLOR, opacity * 0.8);
        pen.line_between(from.at, to.at);
    }
}
