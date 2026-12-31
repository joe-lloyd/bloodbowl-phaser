use alloc::rc::Rc;
use core::cell::Cell;

use domain::{
    events::{CrowdTakesBall, Event},
    rules::pitch_squares::is_on_pitch,
    square::Square,
};

use super::{
    cast::{Fan, GOBLIN, fan_for},
    side::{LOOSE_BALL, Side},
    thrower::{Entrance, FanThrower},
};
use crate::{
    ball::{Ball, BallSprite},
    camera::CameraController,
    ground::CrewRoom,
    iso::pixel_to_grid,
    show::{Missing, Show, on},
    tasks::Stopped,
};

pub(crate) struct CrowdThrowers {
    show: Show,
    ball: Rc<Ball>,
    camera: Rc<CameraController>,
    turn: Cell<usize>,
}

struct Catch {
    turn: usize,
    ball: Rc<BallSprite>,
    fan: &'static Fan,
    from: Square,
    into: Square,
}

impl CrowdThrowers {
    pub(crate) fn install(show: &Show, ball: &Rc<Ball>, camera: &Rc<CameraController>) {
        let throwers = Rc::new(Self {
            show: show.clone(),
            ball: Rc::clone(ball),
            camera: Rc::clone(camera),
            turn: Cell::default(),
        });
        throwers.load_next();
        on!(show, Flights, Event::CrowdTakesBall(taken) => throwers.take(taken));
    }

    fn next(&self) -> &'static Fan {
        fan_for(self.show.live().dice.initial(), self.turn.get())
    }

    fn load_next(&self) {
        let (stage, fan) = (self.show.stage(), self.next());
        if self.show.device().has_reduced_motion || stage.texture(&fan.key()).is_some() {
            return;
        }
        let load = CrewRoom::load(self.show.clone(), fan.key(), fan.path());
        stage.spawn(async move { load.await.map_err(|Missing| Stopped) });
    }

    fn take(self: &Rc<Self>, taken: &CrowdTakesBall) {
        let (this, id) = (Rc::clone(self), taken.presentation.clone());
        let format = self.show.seen().format;
        let exit = taken.exit.filter(|exit| !is_on_pitch(&format, *exit));
        let into = exit.or_else(|| self.ball.crowd_beside(taken.from));
        let fan = self.next();
        let turn = self.turn.get().wrapping_add(1);
        self.turn.set(turn);
        let caught = into.map(|into| Catch {
            turn,
            ball: self.ball.leave_pitch(into),
            fan,
            from: taken.from,
            into,
        });
        self.show.stage().spawn(async move {
            let result = match caught {
                Some(caught) => this.fetch(caught).await,
                None => Ok(()),
            };
            this.load_next();
            this.show.acknowledge(&id);
            result
        });
    }

    fn still_wants(&self, turn: usize, ball: &Rc<BallSprite>) -> bool {
        self.turn.get() == turn && self.ball.is_in_crowd(ball)
    }

    async fn fetch(&self, caught: Catch) -> Result<(), Stopped> {
        let Catch {
            turn,
            ball,
            fan,
            from,
            into,
        } = caught;
        self.show.playback().dice().landed().await;
        ball.settled().await;
        if !self.still_wants(turn, &ball) {
            return Ok(());
        }
        let format = self.show.seen().format;
        let side = Side::of(format.layout, from, into);
        if ball.carrier().is_some() || is_on_pitch(&format, pixel_to_grid(ball.position())) {
            self.ball.drop_in_crowd(&ball, side.at(LOOSE_BALL)).await;
        }
        let stage = self.show.stage();
        let mut ready = [fan, &GOBLIN]
            .into_iter()
            .filter_map(|fan| Some((fan, stage.texture(&fan.key())?)));
        let wanted = ready.next().filter(|_| self.still_wants(turn, &ball));
        let Some((fan, texture)) = wanted else {
            return Ok(());
        };
        self.camera.keep_in_view(&side.edges(from));
        let thrower = FanThrower::new(Entrance {
            show: self.show.clone(),
            camera: Rc::clone(&self.camera),
            fan,
            texture,
            side,
            ball,
        });
        self.ball.hand_to_crowd(Rc::<FanThrower>::clone(&thrower));
        thrower.fetch().await
    }
}
