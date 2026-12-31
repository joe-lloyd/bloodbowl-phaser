use alloc::{boxed::Box, rc::Rc, string::String};
use core::cell::Cell;

use domain::{
    events::{
        BallFlight, BallKicked, CameraReset, CameraTrackBall, Event, KickoffBallLanding,
        PassAttempted, PassFumbled, PitchCue, PuntDeclared,
    },
    ids::PlayerId,
    json::Json,
    rules::pitch_squares::is_on_pitch,
    square::Square,
    state::words::Phase,
};

use super::{
    keeper::Ball,
    sprite::{BallSprite, CARRIED_HEIGHT, Flight, Landing, Style},
};
use crate::{
    ground::Leave,
    iso::grid_point_to_pixel,
    maths::hypot,
    show::on,
    stage::{Ease, Point, Prop, Tween},
    tasks::Moment,
};

const HANG_HEIGHT: f64 = 9.0;
const SKY_HEIGHT: f64 = 9.0;
const FUMBLE_REST_MS: f64 = 150.0;

struct Pass<'a> {
    flight: &'a PassAttempted,
    until: f64,
}

pub(super) struct Flights {
    ball: Rc<Ball>,
    moves: Cell<u32>,
    throws: Cell<u32>,
    kicks: Cell<u32>,
    is_airborne: Cell<bool>,
}

fn span((from, to): (Square, Square)) -> f64 {
    let step = to.minus(from);
    hypot(f64::from(step.x), f64::from(step.y))
}

fn leg(kind: &str, to: Point, squares: f64) -> Flight {
    match kind {
        "drop" => Flight {
            ease: Ease::QuadIn,
            ..Flight::new(to, 650.0, 0.0)
        },
        "throw-in" => Flight::new(to, 500.0 + squares * 70.0, 1.0 + squares * 0.6),
        _ => Flight::new(to, 260.0 + squares * 60.0, 0.6),
    }
}

fn pass_flight(pass: &Pass, (progress, release): (f64, f64)) -> Flight {
    let Pass { flight, until } = pass;
    let (from, end) = (flight.from, flight.final_position);
    let squares = span((from, end));
    let part = until - progress;
    let apex = 1.0 + squares * 0.6;
    let step = end.minus(from);
    let to = grid_point_to_pixel(
        f64::from(from.x) + f64::from(step.x) * until + 0.5,
        f64::from(from.y) + f64::from(step.y) * until + 0.5,
    );
    let may_roll = *until < 1.0 || end == flight.to;
    let duration = release + ((500.0 + squares * 70.0) * part).max(180.0);
    Flight {
        end_height: (1.0 - until) * (CARRIED_HEIGHT + 4.0 * apex * until),
        landing: if may_roll {
            Landing::BeforeRoll
        } else {
            Landing::Free
        },
        ..Flight::new(to, duration, apex * part * part)
    }
}

impl Flights {
    pub(super) fn install(ball: &Rc<Ball>) {
        let flights = Rc::new(Self {
            ball: Rc::clone(ball),
            moves: Cell::default(),
            throws: Cell::default(),
            kicks: Cell::default(),
            is_airborne: Cell::default(),
        });
        flights.listen_to_passes();
        flights.listen_to_kicks();
        flights.listen_to_places();
    }

    fn phase(&self) -> Phase {
        self.ball.show.seen().phase
    }

    fn is_playing(&self) -> bool {
        self.phase() == Phase::Play
    }

    fn listen_to_passes(self: &Rc<Self>) {
        let show = &self.ball.show;
        let this = Rc::clone(self);
        on!(show, Flights, Event::BallFlight(flight) => {
            let (that, flight) = (Rc::clone(&this), flight.clone());
            this.ball.show.stage().spawn(async move {
                that.fly(&flight).await;
                that.ball.show.acknowledge(&flight.presentation);
            });
        });
        let this = Rc::clone(self);
        on!(show, Handlers, Event::PassDeclared(pass) => {
            this.track(Some(pass.player), 800.0);
        });
        let this = Rc::clone(self);
        on!(show, Handlers, Event::PassApproach(pass) => {
            this.pass(&Pass {
                flight: &PassAttempted {
                    presentation_id: pass.presentation_id.clone(),
                    progress: pass.progress.clone(),
                    player: pass.player,
                    from: pass.from,
                    to: pass.to,
                    pass_type: pass.pass_type.clone(),
                    accurate: pass.accurate,
                    final_position: pass.final_position,
                    scatter_path: None,
                },
                until: crate::maths::number_or_zero(&pass.until),
            });
        });
        let this = Rc::clone(self);
        on!(show, Handlers, Event::PassAttempted(flight) => {
            this.pass(&Pass { flight, until: 1.0 });
        });
        let this = Rc::clone(self);
        on!(show, Handlers, Event::PassFumbled(fumble) => this.fumble(fumble));
        let this = Rc::clone(self);
        on!(show, Handlers, Event::PuntDeclared(punt) => this.punt(punt));
    }

    fn listen_to_kicks(self: &Rc<Self>) {
        let show = &self.ball.show;
        let this = Rc::clone(self);
        on!(show, Handlers, Event::BallKicked(kick) => this.kick(kick));
        let this = Rc::clone(self);
        on!(show, Handlers, Event::KickoffAirbornePositionChanged(at) => {
            if this.is_airborne.get() {
                this.drift(Square::of(at.x, at.y));
            }
        });
        let this = Rc::clone(self);
        on!(show, Handlers, Event::KickoffBallLanding(landing) => this.land_kick(landing));
        let this = Rc::clone(self);
        on!(show, Handlers, Event::KickoffSequenceCompleted(_) => {
            this.is_airborne.set(false);
            this.forget_kick(Leave::Faded);
        });
        let this = Rc::clone(self);
        on!(show, Handlers, Event::GameStateRestored(_) => this.restore_kick());
    }

    fn listen_to_places(self: &Rc<Self>) {
        let show = &self.ball.show;
        let this = Rc::clone(self);
        on!(show, Board, Event::PlayerPushedIntoCrowd(push) => this.ball.go_with(push.player));
        let this = Rc::clone(self);
        on!(show, Board, Event::RefreshBoard | Event::GameStateRestored(_) => {
            this.ball.reconcile();
        });
        let this = Rc::clone(self);
        on!(show, Board, Event::SyncBoard(Some(sync)) => {
            if sync.positions && this.phase() != Phase::Setup {
                this.ball.reconcile();
            }
        });
        let this = Rc::clone(self);
        on!(show, Phases, Event::PhaseChanged(_) => {
            this.settle_ball();
            if this.is_playing() {
                this.ball.reconcile();
            }
        });
        let this = Rc::clone(self);
        on!(show, Handlers, Event::PlayerStatusChanged(_) => {
            if this.is_playing() {
                this.ball.reconcile();
            }
        });
        let this = Rc::clone(self);
        on!(show, Handlers, Event::BallPickup(_) => {
            if this.is_playing() {
                this.settle_ball();
                this.ball.reconcile();
            }
        });
        let this = Rc::clone(self);
        on!(show, Handlers, Event::BallPlaced(placed) => {
            if placed.awaits_follow_up != Some(true) {
                this.put_ball(Square::of(placed.x, placed.y));
            }
        });
    }

    fn put_ball(&self, at: Square) {
        if self.is_playing() {
            self.settle_ball();
            self.ball.reconcile();
        } else if self.phase() == Phase::Kickoff && !self.is_airborne.get() {
            self.ball.place(at, 0.0);
        }
    }

    fn settle_ball(&self) {
        self.moves.set(self.moves.get() + 1);
        self.ball.pitch.clear_ball_landing(Leave::Faded);
    }

    fn track(&self, player: Option<PlayerId>, ms: f64) {
        let track = CameraTrackBall {
            player,
            animation_duration: Json::Real(ms),
        };
        self.ball.show.tell(&Event::CameraTrackBall(track));
    }

    fn cue(self: &Rc<Self>, cue: PitchCue) -> Box<dyn FnOnce()> {
        let show = self.ball.show.clone();
        Box::new(move || show.tell(&Event::PitchCue(cue)))
    }

    fn acknowledge_after(&self, landed: Moment, id: Option<&String>) {
        let (ball, id) = (Rc::clone(&self.ball), id.cloned());
        self.ball.show.stage().spawn(async move {
            landed.await;
            ball.pitch.clear_ball_landing(Leave::Landed);
            if let Some(id) = id {
                ball.show.acknowledge(&id);
            }
        });
    }

    fn comes_back(&self, flight: &BallFlight) -> bool {
        is_on_pitch(&self.ball.show.seen().format, flight.to)
    }

    async fn fly(self: &Rc<Self>, flight: &BallFlight) {
        let Ball { show, pitch, .. } = &*self.ball;
        let throw = self.throws.get() + 1;
        self.throws.set(throw);
        show.playback().dice().landed().await;
        let comes_back = self.comes_back(flight);
        if comes_back {
            pitch.mark_ball_landing(flight.to);
        }
        let first = pitch.get_pixel_position(*flight.via.first().unwrap_or(&flight.to));
        let style = self.ball.thrown_by_crowd(first).await;
        let Some(ball) = self.taking_off(flight) else {
            return;
        };
        let is_latest = || self.throws.get() == throw;
        self.fly_legs(&ball, flight, (style, &is_latest)).await;
        if comes_back && is_latest() {
            pitch.clear_ball_landing(Leave::Landed);
            ball.bounce().await;
        }
    }

    async fn fly_legs(
        &self,
        ball: &Rc<BallSprite>,
        flight: &BallFlight,
        (first, is_latest): (Style, &dyn Fn() -> bool),
    ) {
        let mut style = first;
        let mut from = flight.from.unwrap_or(flight.to);
        for stop in flight.via.iter().chain([&flight.to]) {
            let at = self.ball.pitch.get_pixel_position(*stop);
            let leg = leg(&flight.kind, at, span((from, *stop)));
            let duration = leg.duration * style.time;
            let apex = leg.apex * style.apex;
            self.track(None, duration);
            ball.fly_to(Flight {
                duration,
                apex,
                ..leg
            })
            .await;
            if !is_latest() {
                return;
            }
            style = Style::PLAIN;
            from = *stop;
        }
    }

    fn taking_off(&self, flight: &BallFlight) -> Option<Rc<BallSprite>> {
        if !self.comes_back(flight) {
            let near = flight.via.first().copied().or(flight.from);
            return Some(self.ball.leave_pitch(near.unwrap_or(flight.to)));
        }
        self.ball.back_on_pitch();
        if flight.kind == "drop" {
            self.ball.place(flight.to, SKY_HEIGHT);
        } else if self.ball.sprite().is_none() {
            self.ball.place(flight.from.unwrap_or(flight.to), 0.0);
        }
        self.ball.sprite()
    }

    fn pass(self: &Rc<Self>, pass: &Pass) {
        let Pass { flight, until } = pass;
        let progress = flight
            .progress
            .as_ref()
            .map_or(0.0, crate::maths::number_or_zero);
        let is_first = progress == 0.0;
        let ball = if is_first {
            self.ball.leaving(flight.from, CARRIED_HEIGHT)
        } else {
            self.ball.sprite()
        };
        let Some(ball) = ball else {
            return self.acknowledge(flight.presentation_id.as_ref());
        };
        let release = if is_first { self.throw(flight) } else { 0.0 };
        self.track(None, 1000.0);
        let landed = ball.fly_to(Flight {
            release,
            on_launch: is_first.then(|| self.throw_cue(flight)),
            ..pass_flight(pass, (progress, release))
        });
        if *until < 1.0 {
            let (this, id) = (Rc::clone(self), flight.presentation_id.clone());
            self.ball.show.stage().spawn(async move {
                landed.await;
                this.acknowledge(id.as_ref());
            });
        } else {
            self.acknowledge_after(landed, flight.presentation_id.as_ref());
        }
    }

    fn acknowledge(&self, id: Option<&String>) {
        if let Some(id) = id {
            self.ball.show.acknowledge(id);
        }
    }

    fn throw_cue(self: &Rc<Self>, flight: &PassAttempted) -> Box<dyn FnOnce()> {
        let is_long = matches!(flight.pass_type.as_str(), "Long Pass" | "Long Bomb");
        self.cue(if is_long {
            PitchCue::LongThrow
        } else {
            PitchCue::Throw
        })
    }

    fn throw(&self, flight: &PassAttempted) -> f64 {
        let pitch = &self.ball.pitch;
        let thrower = self.ball.players.sprite(flight.player);
        if let Some(thrower) = &thrower {
            thrower.throw_pass(pitch.get_pixel_position(flight.to));
        }
        pitch.clear_other_coach_target(Leave::Faded);
        pitch.mark_ball_landing(flight.final_position);
        let release = thrower.and_then(|thrower| thrower.pass_release());
        release.unwrap_or(0.0)
    }

    fn punt(&self, punt: &PuntDeclared) {
        let Some(ball) = self.ball.sprite() else {
            return self.ball.show.acknowledge(&punt.presentation_id);
        };
        let pitch = &self.ball.pitch;
        pitch.mark_ball_landing(punt.landing);
        let to = pitch.get_pixel_position(punt.landing);
        let landed = ball.fly_to(Flight::new(to, 900.0, 7.0));
        self.acknowledge_after(landed, Some(&punt.presentation_id));
    }

    fn fumble(self: &Rc<Self>, fumble: &PassFumbled) {
        let Some(ball) = self.ball.sprite() else {
            return self.acknowledge(fumble.presentation_id.as_ref());
        };
        let (this, fumble, moves) = (Rc::clone(self), fumble.clone(), self.moves.get());
        let dice = self.ball.show.playback().dice();
        self.ball.show.stage().spawn(async move {
            dice.landed().await;
            this.ball.players.settled_on(fumble.position).await;
            ball.arrived().await;
            if this.moves.get() == moves {
                this.drop_from(&fumble).await;
            }
            if this.moves.get() == moves {
                this.ball.pitch.clear_ball_landing(Leave::Landed);
            }
            let clock = this.ball.show.playback();
            clock.clock().wait(FUMBLE_REST_MS).await;
            this.acknowledge(fumble.presentation_id.as_ref());
        });
    }

    async fn drop_from(self: &Rc<Self>, fumble: &PassFumbled) {
        let ball = self.ball.leaving(fumble.position, 1.0);
        self.ball.pitch.mark_ball_landing(fumble.bounce_position);
        let to = self.ball.pitch.get_pixel_position(fumble.bounce_position);
        if let Some(ball) = ball {
            let on_launch = Some(self.cue(PitchCue::Bounce));
            let flight = Flight {
                on_launch,
                ..Flight::new(to, 380.0, 0.9)
            };
            ball.fly_to(flight).await;
        }
    }

    fn kick(self: &Rc<Self>, kick: &BallKicked) {
        let end = Square::of(kick.final_x, kick.final_y);
        if kick.is_touchback {
            self.forget_kick(Leave::Faded);
        } else {
            self.show_once_rolled(end);
        }
        let game = self.ball.show.seen();
        let kicker = game.find(kick.player).and_then(|kicker| kicker.at);
        let target = Square::of(kick.target_x, kick.target_y);
        self.ball.place(kicker.unwrap_or(target), 0.3);
        self.is_airborne.set(true);
        self.track(None, 1400.0);
        if let Some(ball) = self.ball.sprite() {
            let to = self.ball.pitch.get_pixel_position(end);
            ball.fly_to(Flight {
                end_height: HANG_HEIGHT,
                ease: Ease::SineOut,
                ..Flight::new(to, 1400.0, 6.0)
            });
        }
    }

    fn drift(self: &Rc<Self>, at: Square) {
        if let Some(ball) = self.ball.sprite() {
            let to = self.ball.pitch.get_pixel_position(at);
            ball.fly_to(Flight {
                end_height: HANG_HEIGHT,
                ease: Ease::SineInOut,
                ..Flight::new(to, 800.0, 1.5)
            });
        }
        self.show_once_rolled(at);
    }

    fn land_kick(self: &Rc<Self>, landing: &KickoffBallLanding) {
        let square = landing.landing_square.filter(|_| !landing.is_touchback);
        let ball = self.ball.sprite();
        if square.is_none() || ball.is_none() {
            self.forget_kick(Leave::Faded);
        }
        let Some(ball) = ball else {
            return;
        };
        let Some(square) = square else {
            return self.lose_kick(&ball);
        };
        let to = self.ball.pitch.get_pixel_position(square);
        let landed = ball.fly_to(Flight {
            ease: Ease::QuadIn,
            ..Flight::new(to, 650.0, 0.0)
        });
        let this = Rc::clone(self);
        self.ball.show.stage().spawn(async move {
            landed.await;
            this.forget_kick(Leave::Landed);
            ball.bounce().await;
        });
    }

    fn lose_kick(&self, ball: &BallSprite) {
        let fade = Tween::of(ball.node()).to(Prop::Alpha, 0.0);
        let show = &self.ball.show;
        show.stage().tween(fade.duration(500.0).ease(Ease::QuadIn));
        show.tell(&Event::CameraReset(CameraReset {
            duration: Some(Json::Whole(900)),
        }));
    }

    fn restore_kick(self: &Rc<Self>) {
        let game = self.ball.show.seen();
        let is_airborne = game.phase == Phase::Kickoff && game.kick.is_some();
        let square = game.ball_square(0).filter(|_| is_airborne);
        self.is_airborne.set(square.is_some());
        match square {
            Some(square) => {
                self.ball.place(square, HANG_HEIGHT);
                self.show_once_rolled(square);
            }
            None => self.forget_kick(Leave::Faded),
        }
    }

    fn forget_kick(&self, leave: Leave) {
        self.kicks.set(self.kicks.get() + 1);
        self.ball.pitch.clear_ball_landing(leave);
    }

    fn show_once_rolled(self: &Rc<Self>, square: Square) {
        self.forget_kick(Leave::Faded);
        let (this, kick) = (Rc::clone(self), self.kicks.get());
        let show = &self.ball.show;
        let (dice, turn) = (show.playback().dice(), show.stage().next_step());
        show.stage().spawn(async move {
            turn.await;
            dice.landed().await;
            if kick == this.kicks.get() {
                this.ball.pitch.mark_ball_landing(square);
            }
        });
    }
}
