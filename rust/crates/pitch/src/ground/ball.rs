use alloc::{boxed::Box, rc::Rc, vec::Vec};
use core::cell::RefCell;

use domain::{events::Event, square::Square};

use super::pitch::{Pitch, STEP_MS};
use crate::{
    playback::Drawing,
    show::{Show, on},
    stage::{Ease, Node, Prop, Size, Stroke, Tween},
    tasks::Task,
};

const LEATHER: u32 = 0x00a0_5a2c;
const LACE: u32 = 0x00ff_f4dc;
const HEIGHT: f64 = 14.0;
const FLIGHT_MS: f64 = 600.0;
const DEPTH: f64 = 6000.0;

pub struct Ball {
    show: Show,
    pitch: Rc<Pitch>,
    node: Node,
    flight: RefCell<Option<Task>>,
}

struct Trip {
    squares: Vec<Square>,
    ms: f64,
    presentation: Option<alloc::string::String>,
}

impl Ball {
    #[must_use]
    pub fn new(show: &Show, pitch: &Rc<Pitch>) -> Rc<Self> {
        let stage = show.stage();
        let node = stage.ellipse(stage.world(), Size::new(18.0, 13.0));
        stage.set_fill_style(node, LEATHER, 1.0);
        stage.set_stroke_style(node, Stroke::new(2.0, LACE, 1.0));
        stage.set_depth(node, DEPTH);
        let ball = Rc::new(Self {
            show: show.clone(),
            pitch: Rc::clone(pitch),
            node,
            flight: RefCell::default(),
        });
        ball.reconcile();
        ball.listen_to_places();
        ball.listen_to_flights();
        let this = Rc::clone(&ball);
        show.draws(move || this.arrived());
        ball
    }

    #[must_use]
    pub const fn node(&self) -> Node {
        self.node
    }

    fn listen_to_places(self: &Rc<Self>) {
        let show = &self.show;
        let this = Rc::clone(self);
        on!(
            show,
            Handlers,
            Event::BallPlaced(_)
                | Event::BallPickup(_)
                | Event::RefreshBoard
                | Event::PhaseChanged(_)
                | Event::GameStateRestored(_)
                | Event::KickoffAirbornePositionChanged(_)
                | Event::KickoffBallLanding(_) => this.reconcile()
        );
        let this = Rc::clone(self);
        on!(show, Handlers, Event::PlayerMoved(moved) => {
            if let Some(path) = &moved.ball_path {
                this.fly(Trip { squares: path.clone(), ms: STEP_MS, presentation: None });
            }
        });
    }

    fn listen_to_flights(self: &Rc<Self>) {
        let show = &self.show;
        let this = Rc::clone(self);
        on!(show, Flights, Event::BallFlight(flight) => {
            let stops = flight.via.iter().copied().chain([flight.to]);
            let presentation = Some(flight.presentation.clone());
            this.fly(Trip { squares: stops.collect(), ms: FLIGHT_MS, presentation });
        });
        let this = Rc::clone(self);
        on!(show, Handlers, Event::PassAttempted(pass) => {
            let presentation = pass.presentation_id.clone();
            let squares = Vec::from([pass.final_position]);
            this.fly(Trip { squares, ms: FLIGHT_MS, presentation });
        });
        let this = Rc::clone(self);
        on!(show, Handlers, Event::PassApproach(pass) => {
            let presentation = pass.presentation_id.clone();
            this.fly(Trip { squares: Vec::from([pass.to]), ms: FLIGHT_MS, presentation });
        });
        let this = Rc::clone(self);
        on!(show, Handlers, Event::PassFumbled(fumble) => {
            let presentation = fumble.presentation_id.clone();
            let squares = Vec::from([fumble.bounce_position]);
            this.fly(Trip { squares, ms: STEP_MS * 2.0, presentation });
        });
        let this = Rc::clone(self);
        on!(show, Handlers, Event::PuntDeclared(punt) => {
            let presentation = Some(punt.presentation_id.clone());
            let squares = Vec::from([punt.landing]);
            this.fly(Trip { squares, ms: FLIGHT_MS, presentation });
        });
    }

    fn fly(self: &Rc<Self>, trip: Trip) {
        let this = Rc::clone(self);
        let stage = self.show.stage();
        stage.set_visible(self.node, true);
        stage.kill_tweens_of(self.node);
        let flight = stage.spawn_for(self.node, async move {
            for square in trip.squares {
                let at = this.pitch.get_pixel_position(square);
                let tween = Tween::of(this.node)
                    .to(Prop::X, at.x)
                    .to(Prop::Y, at.y - HEIGHT);
                this.show
                    .stage()
                    .tween(tween.duration(trip.ms).ease(Ease::Linear))
                    .await?;
            }
            if let Some(id) = &trip.presentation {
                this.show.acknowledge(id);
            }
            Ok(())
        });
        self.flight.replace(Some(flight));
    }

    fn is_flying(&self) -> bool {
        let flight = self.flight.borrow();
        flight.as_ref().is_some_and(|flight| !flight.has_ended())
    }

    fn arrived(&self) -> Drawing {
        let flight = self.flight.borrow().clone();
        Box::pin(async move {
            if let Some(flight) = flight {
                flight.await;
            }
        })
    }

    fn reconcile(&self) {
        let stage = self.show.stage();
        let at = self.show.seen().ball_square(0);
        stage.set_visible(self.node, at.is_some());
        if let Some(square) = at.filter(|_| !self.is_flying()) {
            let at = self.pitch.get_pixel_position(square);
            stage.set_position(self.node, at.x, at.y - HEIGHT);
        }
    }
}
