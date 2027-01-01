use alloc::{boxed::Box, rc::Rc};
use core::cell::{Cell, RefCell};

use domain::events::{Event, PitchCue};

use crate::{
    ground::loose_ball_tile,
    maths::{hypot, square_root},
    playback::Drawing,
    players::{BallTrail, PLAYER_DEPTH, PlayerSprite},
    show::{Motion, Show},
    stage::{Ease, Node, Playing, Point, Size, Stage, Stroke, Tween},
    tasks::Moment,
};

pub(super) const CARRIED_HEIGHT: f64 = 1.0;

const UP_PER_METRE: f64 = -21.650_635_094_610_966;
const REST_Y: f64 = -4.0;
const LYING_HEIGHT: f64 = 0.02;
const HIGH: f64 = 2.5;
const HIGH_DEPTH: f64 = 5000.0;
const SPIN: f64 = 0.25;
const STOP_MS: f64 = 400.0;
const SLOWEST: f64 = 0.01;
const LEATHER: u32 = 0x008b_4513;
const SEAM: u32 = 0x002a_1408;
const WHITE: u32 = 0x00ff_ffff;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(super) enum Landing {
    BeforeRoll,
    Free,
}

pub(super) struct Flight {
    pub(super) to: Point,
    pub(super) duration: f64,
    pub(super) apex: f64,
    pub(super) end_height: f64,
    pub(super) ease: Ease,
    pub(super) release: f64,
    pub(super) landing: Landing,
    pub(super) on_launch: Option<Box<dyn FnOnce()>>,
}

impl Flight {
    pub(super) const fn new(to: Point, duration: f64, apex: f64) -> Self {
        Self {
            to,
            duration,
            apex,
            end_height: 0.0,
            ease: Ease::Linear,
            release: 0.0,
            landing: Landing::Free,
            on_launch: None,
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub(crate) struct Style {
    pub(crate) time: f64,
    pub(crate) apex: f64,
}

impl Style {
    pub(crate) const PLAIN: Self = Self {
        time: 1.0,
        apex: 1.0,
    };
}

struct Path {
    from: Cell<Point>,
    from_height: f64,
    to: Point,
    apex: f64,
    end_height: f64,
    duration: f64,
    delay: f64,
    braking: f64,
}

struct Flying {
    playing: Playing,
    landed: Moment,
}

type Holder = RefCell<Option<Rc<PlayerSprite>>>;

pub(crate) struct BallSprite {
    show: Show,
    node: Node,
    ball: Node,
    ground_tile: Node,
    shadow: Node,
    height: Cell<f64>,
    trail: BallTrail,
    holder: Holder,
    bound: Holder,
    plan: Cell<u32>,
    flight: RefCell<Option<Flying>>,
    landing: RefCell<Option<Moment>>,
}

fn is_same(held: &Holder, sprite: &Rc<PlayerSprite>) -> bool {
    let held = held.borrow();
    held.as_ref().is_some_and(|held| Rc::ptr_eq(held, sprite))
}

fn leather(stage: &Stage, parent: Node) -> Node {
    let ball = stage.container(parent);
    let leather = stage.ellipse(ball, Size::new(15.0, 10.0));
    stage.set_fill_style(leather, LEATHER, 1.0);
    stage.set_stroke_style(leather, Stroke::new(1.5, SEAM, 1.0));
    let laces = stage.graphics(ball);
    stage.draw(laces, |pen| {
        pen.line_style(1.5, WHITE, 1.0);
        pen.line_between((-4.0, 0.0), (4.0, 0.0));
        pen.line_between((-2.0, -2.0), (-2.0, 2.0));
        pen.line_between((1.0, -2.0), (1.0, 2.0));
    });
    ball
}

impl BallSprite {
    pub(super) fn new(show: &Show, at: Point) -> Rc<Self> {
        let stage = show.stage();
        let node = stage.container(stage.world());
        stage.set_position(node, at.x, at.y);
        let ground_tile = loose_ball_tile(stage, node);
        let shadow = stage.ellipse(node, Size::new(16.0, 7.0));
        stage.set_fill_style(shadow, 0, 0.45);
        let sprite = Rc::new(Self {
            node,
            ball: leather(stage, node),
            ground_tile,
            shadow,
            height: Cell::new(0.0),
            trail: BallTrail::new(show),
            holder: Holder::default(),
            bound: Holder::default(),
            plan: Cell::default(),
            flight: RefCell::default(),
            landing: RefCell::default(),
            show: show.clone(),
        });
        sprite.set_height(0.0);
        sprite
    }

    fn stage(&self) -> &Stage {
        self.show.stage()
    }

    pub(super) const fn node(&self) -> Node {
        self.node
    }

    pub(crate) fn position(&self) -> Point {
        self.stage().position(self.node)
    }

    fn set_position(&self, at: Point) {
        self.stage().set_position(self.node, at.x, at.y);
    }

    pub(super) fn is_active(&self) -> bool {
        self.stage().is_alive(self.node)
    }

    pub(crate) fn carrier(&self) -> Option<Rc<PlayerSprite>> {
        self.holder.borrow().clone()
    }

    pub(super) fn is_held_by(&self, sprite: &Rc<PlayerSprite>) -> bool {
        is_same(&self.holder, sprite)
    }

    pub(super) fn is_bound_to(&self, sprite: &Rc<PlayerSprite>) -> bool {
        is_same(&self.bound, sprite)
    }

    pub(super) fn is_busy(&self) -> bool {
        self.holder.borrow().is_some()
            || self.bound.borrow().is_some()
            || self.flight.borrow().is_some()
    }

    pub(super) fn distance_to(&self, at: Point) -> f64 {
        let here = self.position();
        hypot(here.x - at.x, here.y - at.y)
    }

    pub(super) fn rests_at(&self, at: Point) -> bool {
        let is_loose = self.flight.borrow().is_none() && self.holder.borrow().is_none();
        is_loose && self.distance_to(at) < 1.0
    }

    pub(super) fn arrived(&self) -> Drawing {
        crate::playback::when_finished(self.landing.borrow().clone())
    }

    pub(crate) fn settled(&self) -> Drawing {
        let motion = |held: &Holder| held.borrow().as_ref().map(|held| held.motion());
        let motions = [motion(&self.holder), motion(&self.bound)];
        let arrived = self.arrived();
        Box::pin(async move {
            for motion in motions.into_iter().flatten() {
                motion.await;
            }
            arrived.await;
        })
    }

    fn next_plan(&self) -> u32 {
        let plan = self.plan.get() + 1;
        self.plan.set(plan);
        plan
    }

    pub(super) fn carry(&self, carrier: Option<Rc<PlayerSprite>>) {
        self.next_plan();
        self.attach(carrier);
    }

    pub(super) fn carry_after(
        self: &Rc<Self>,
        (carrier, ready): (&Rc<PlayerSprite>, Drawing),
        then: impl FnOnce() + 'static,
    ) {
        self.bound.replace(Some(Rc::clone(carrier)));
        let (this, carrier) = (Rc::clone(self), Rc::clone(carrier));
        self.when(ready, move || {
            this.attach(Some(carrier));
            then();
        });
    }

    pub(super) fn drop_after(self: &Rc<Self>, ready: Drawing, land: impl FnOnce() + 'static) {
        self.bound.take();
        self.when(ready, land);
    }

    fn when(self: &Rc<Self>, ready: Drawing, step: impl FnOnce() + 'static) {
        let (this, plan) = (Rc::clone(self), self.next_plan());
        self.stage().spawn(async move {
            ready.await;
            if plan == this.plan.get() && this.is_active() {
                step();
            }
        });
    }

    fn rest_y(&self) -> f64 {
        self.height.get() * UP_PER_METRE + REST_Y
    }

    pub(super) fn tick(&self) -> Motion {
        self.follow();
        self.trail.tick()
    }

    fn follow(&self) {
        let Some(carrier) = self.carrier() else {
            return;
        };
        if !carrier.is_active() {
            return self.attach(None);
        }
        let hand = carrier.hand(Point::new(0.0, self.rest_y()));
        self.set_position(carrier.position());
        self.stage().set_position(self.ball, hand.x, hand.y);
        self.stage().set_depth(self.node, carrier.depth() + 1.0);
    }

    fn attach(&self, carrier: Option<Rc<PlayerSprite>>) {
        self.bound.replace(carrier.clone());
        let is_kept = match &carrier {
            Some(carrier) => self.is_held_by(carrier),
            None => self.holder.borrow().is_none(),
        };
        if is_kept {
            return;
        }
        if self.holder.take().is_some() {
            self.release();
        }
        if carrier.as_ref().is_some_and(|p| p.carries_imp_ball()) {
            self.stage()
                .set_scale_xy(self.ball, 9.24 / 15.0, 6.05 / 10.0);
        }
        if carrier.is_some() {
            self.holder.replace(carrier);
            self.stop_flight();
            self.set_height(CARRIED_HEIGHT);
            self.follow();
        }
    }

    fn release(&self) {
        self.stage().set_scale(self.ball, 1.0);
        let (at, rest) = (self.position(), self.rest_y());
        let ball = self.stage().position(self.ball);
        self.set_position(Point::new(at.x + ball.x, at.y + ball.y - rest));
        self.stage().set_position(self.ball, 0.0, rest);
    }

    pub(super) fn destroy(&self) {
        self.next_plan();
        self.trail.destroy();
        self.stage().destroy(self.node);
    }

    pub(super) fn height(&self) -> f64 {
        self.height.get()
    }

    pub(super) fn set_height(&self, metres: f64) {
        self.height.set(metres.max(0.0));
        let stage = self.stage();
        let is_lying = metres <= 0.0 && self.flight.borrow().is_none();
        stage.set_visible(self.ground_tile, is_lying);
        stage.set_y(self.ball, self.rest_y());
        let spread = 1.0 / (1.0 + self.height.get() * 0.08);
        stage.set_scale(self.shadow, spread);
        stage.set_alpha(self.shadow, 0.45 * spread);
        let lifted = if metres > HIGH { HIGH_DEPTH } else { 1.0 };
        stage.set_depth(self.node, PLAYER_DEPTH + self.position().y + lifted);
    }

    pub(super) fn put_down(&self, at: Point) {
        self.stage().kill_tweens_of(self.node);
        self.stop_flight();
        self.carry(None);
        self.set_position(at);
        self.stage().set_alpha(self.node, 1.0);
        self.stage().set_visible(self.node, true);
    }

    fn launch(&self, path: &Path) {
        let holder = self.carrier().filter(|_| path.delay > 0.0);
        if let Some(grip) = holder.and_then(|holder| holder.pass_grip()) {
            self.stage().set_position(self.ball, grip.x, grip.y);
        }
        self.attach(None);
        path.from.set(self.position());
        self.trail.start_flight(self.ball_at());
    }

    fn ball_at(&self) -> Point {
        let (at, ball) = (self.position(), self.stage().position(self.ball));
        Point::new(at.x, at.y + ball.y)
    }

    #[cfg(test)]
    pub(super) fn shown_at(&self) -> Point {
        let (at, ball) = (self.position(), self.stage().position(self.ball));
        Point::new(at.x + ball.x, at.y + ball.y)
    }

    fn path_of(&self, flight: &Flight) -> Rc<Path> {
        let is_held = self.holder.borrow().is_some();
        let delay = if is_held { flight.release } else { 0.0 };
        let brakes = flight.landing == Landing::BeforeRoll;
        let has_reduced_motion = self.show.device().has_reduced_motion;
        Rc::new(Path {
            from: Cell::new(self.position()),
            from_height: self.height.get(),
            to: flight.to,
            apex: flight.apex,
            end_height: flight.end_height,
            duration: flight.duration - delay,
            delay,
            braking: if brakes && !has_reduced_motion {
                STOP_MS
            } else {
                0.0
            },
        })
    }

    pub(super) fn fly_to(self: &Rc<Self>, flight: Flight) -> Moment {
        self.stop_flight();
        self.next_plan();
        self.bound.replace(self.carrier());
        let path = self.path_of(&flight);
        self.stage().set_visible(self.ground_tile, false);
        if path.delay == 0.0 {
            self.launch(&path);
        }
        let landed = Moment::new();
        self.landing.replace(Some(landed.clone()));
        let count = self.start_of(&path, flight);
        let (this, flown) = (Rc::clone(self), Rc::clone(&path));
        let count = count.on_update(move |share| this.show_flight(&flown, share));
        let (this, end) = (Rc::clone(self), landed.clone());
        let playing = self.stage().tween(count.on_complete(move || {
            this.trail.end_flight();
            this.settle(path.braking > 0.0);
            end.fire();
        }));
        self.flight.replace(Some(Flying {
            playing,
            landed: landed.clone(),
        }));
        landed
    }

    fn start_of(self: &Rc<Self>, path: &Rc<Path>, flight: Flight) -> Tween {
        let (this, begun) = (Rc::clone(self), Rc::clone(path));
        let start = move || {
            if begun.delay > 0.0 {
                this.launch(&begun);
            }
            if let Some(on_launch) = flight.on_launch {
                on_launch();
            }
        };
        Tween::count(0.0, 1.0)
            .duration(path.duration)
            .delay(path.delay)
            .ease(flight.ease)
            .on_start(start)
    }

    fn show_flight(&self, path: &Path, share: f64) {
        let (from, to) = (path.from.get(), path.to);
        self.set_position(Point::new(
            from.x + (to.x - from.x) * share,
            from.y + (to.y - from.y) * share,
        ));
        self.approach_roll((1.0 - share) * path.duration, path.braking);
        let stage = self.stage();
        let turned = stage.rotation(self.ball) + SPIN * stage.speed();
        stage.set_rotation(self.ball, turned);
        let (low, high) = (path.from_height, path.end_height);
        self.set_height(low + (high - low) * share + 4.0 * path.apex * share * (1.0 - share));
        self.trail.add_point(self.ball_at());
    }

    fn approach_roll(&self, remaining: f64, duration: f64) {
        if duration > 0.0 && remaining * 2.0 < duration {
            let speed = square_root(2.0 * remaining / duration);
            self.stage().set_speed(speed.max(SLOWEST));
        }
    }

    fn settle(&self, has_braked: bool) {
        self.flight.take();
        let is_lying = self.height.get() <= 0.0;
        self.stage().set_visible(self.ground_tile, is_lying);
        self.stage().set_rotation(self.ball, 0.0);
        if has_braked {
            let show = self.show.clone();
            self.show.playback().spawn(async move {
                show.playback().clock().next_step().await;
                if show.stage().speed() > 0.0 {
                    show.stage().set_speed(1.0);
                }
            });
        }
    }

    pub(super) fn stop_flight(&self) {
        let Some(Flying { playing, landed }) = self.flight.take() else {
            return;
        };
        playing.stop();
        self.trail.end_flight();
        self.settle(false);
        landed.fire();
    }

    pub(super) fn hop_into_crowd(self: &Rc<Self>, to: Point) -> Moment {
        self.show.tell(&Event::PitchCue(PitchCue::Bounce));
        self.fly_to(Flight {
            end_height: LYING_HEIGHT,
            ..Flight::new(to, 420.0, 1.3)
        })
    }

    pub(crate) fn hop_to_hand(self: &Rc<Self>, at: Point, hand: Point) -> Moment {
        self.fly_to(Flight {
            end_height: (hand.y - REST_Y) / UP_PER_METRE,
            ..Flight::new(Point::new(at.x + hand.x, at.y), 140.0, 0.3)
        })
    }

    pub(crate) fn hold(&self, at: Point, hand: Point) {
        self.set_position(Point::new(at.x + hand.x, at.y));
        self.set_height((hand.y - REST_Y) / UP_PER_METRE);
    }

    pub(super) fn bounce(self: &Rc<Self>) -> Moment {
        self.fly_to(Flight::new(self.position(), 260.0, 0.5))
    }
}
