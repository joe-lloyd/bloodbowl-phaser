use alloc::{
    boxed::Box,
    collections::VecDeque,
    rc::{Rc, Weak},
    vec::Vec,
};
use core::{
    cell::{Cell, RefCell},
    future::poll_fn,
    task::Poll,
};

use domain::{
    events::Event,
    game::Match,
    reel::{Beat, Said, Shot},
};

use super::{
    audience::{Audience, Drawing},
    clock::Clock,
    dice::DiceWatch,
    exits::Exits,
    gate::Gate,
    moments::{MomentQueue, Stagehands},
    race::race,
};
use crate::tasks::{Moment, Outcome, Task, Tasks};

const BOARD_WAIT_MS: f64 = 6000.0;
const SETTLE_WAIT_MS: f64 = 10_000.0;

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum Pace {
    #[default]
    Real,
    Skipped,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Sprites {
    Moving,
    Held,
}

struct Cue {
    said: Option<Said>,
    game: Rc<Match>,
}

struct Player {
    audience: Weak<dyn Audience>,
    clock: Rc<Clock>,
    dice: Rc<DiceWatch>,
    moments: Rc<MomentQueue>,
    tasks: Tasks,
    gate: Gate,
    exits: Exits,
    cues: RefCell<VecDeque<Cue>>,
    pace: Cell<Pace>,
    is_playing: Cell<bool>,
    more: RefCell<Moment>,
    quiet: RefCell<Moment>,
    skip: RefCell<Moment>,
    hurry: RefCell<Moment>,
}

#[derive(Clone)]
pub struct Playback(Rc<Player>);

async fn is_ready(drawing: &mut Drawing) -> bool {
    poll_fn(|context| Poll::Ready(drawing.as_mut().poll(context).is_ready())).await
}

impl Player {
    fn next(&self) -> Option<Cue> {
        self.cues.borrow_mut().pop_front()
    }

    async fn play(&self) -> ! {
        loop {
            self.is_playing.set(true);
            while let Some(cue) = self.next() {
                self.show(cue).await;
            }
            self.is_playing.set(false);
            let more = self.more.borrow().clone();
            self.quiet.take().fire();
            more.await;
        }
    }

    async fn show(&self, cue: Cue) {
        let Some(audience) = self.audience.upgrade() else {
            return;
        };
        audience.see(cue.game);
        match cue.said {
            None => audience.rest(),
            Some(Said::Event(event)) => audience.hear(&event),
            Some(Said::Beat(Beat::HoldExits)) => self.exits.hold(),
            Some(Said::Beat(Beat::ReleaseExits)) => self.exits.release(),
            Some(Said::Beat(beat)) => {
                let hurry = self.hurry.borrow().clone();
                if self.pace.get() == Pace::Real {
                    race(self.hold(beat), hurry).await;
                }
            }
        }
    }

    async fn hold(&self, beat: Beat) {
        let wait = |ms: u32| self.clock.wait(f64::from(ms));
        match beat {
            Beat::Wait(ms) => wait(ms).await,
            Beat::Skippable(ms) => self.skippable(ms).await,
            Beat::Dice { at_most } => self.dice(at_most).await,
            Beat::MomentsOr(ms) if !self.moments.is_busy() => self.skippable(ms).await,
            Beat::Moments | Beat::MomentsOr(_) => self.moments.when_idle().await,
            Beat::Board => {
                race(self.drawn(), self.clock.wait(BOARD_WAIT_MS)).await;
            }
            Beat::Shown { id, at_most } => {
                race(self.gate.shown(&id), wait(at_most)).await;
            }
            Beat::Coach { id } => self.gate.shown(&id).await,
            Beat::HoldExits | Beat::ReleaseExits => {}
        }
    }

    async fn dice(&self, at_most: Option<u32>) {
        match at_most {
            Some(ms) => {
                race(self.dice.landed(), self.clock.wait(f64::from(ms))).await;
            }
            None => self.dice.landed().await,
        }
    }

    async fn skippable(&self, ms: u32) {
        let skip = self.skip.borrow().clone();
        race(self.clock.wait(f64::from(ms)), skip).await;
    }

    fn drawn(&self) -> Drawing {
        match self.audience.upgrade() {
            Some(audience) => audience.drawn(),
            None => Box::pin(async {}),
        }
    }

    fn is_caught_up(&self) -> bool {
        !self.is_playing.get() && self.cues.borrow().is_empty()
    }

    async fn caught_up(&self) {
        while !self.is_caught_up() {
            let quiet = self.quiet.borrow().clone();
            quiet.await;
        }
    }

    async fn screen_settled(&self, sprites: Sprites) {
        loop {
            let mut board: Drawing = match sprites {
                Sprites::Moving => self.drawn(),
                Sprites::Held => Box::pin(async {}),
            };
            let is_drawn = is_ready(&mut board).await;
            if is_drawn && !self.moments.has_moments_to_show() && !self.dice.in_air() {
                return;
            }
            self.moments.when_shown().await;
            self.dice.landed().await;
            if !is_drawn {
                board.await;
            }
        }
    }
}

impl Playback {
    #[must_use]
    pub fn new(audience: Weak<dyn Audience>) -> Self {
        let clock = Rc::new(Clock::default());
        let dice = Rc::new(DiceWatch::new(Rc::clone(&clock)));
        let tasks = Tasks::default();
        let moments = MomentQueue::new(Stagehands {
            audience: Weak::clone(&audience),
            clock: Rc::clone(&clock),
            dice: Rc::clone(&dice),
            tasks: tasks.clone(),
        });
        Self(Rc::new(Player {
            audience,
            clock,
            dice,
            moments,
            tasks,
            gate: Gate::default(),
            exits: Exits::default(),
            cues: RefCell::default(),
            pace: Cell::default(),
            is_playing: Cell::default(),
            more: RefCell::default(),
            quiet: RefCell::default(),
            skip: RefCell::default(),
            hurry: RefCell::default(),
        }))
    }

    pub fn start(&self) {
        let player = Rc::clone(&self.0);
        self.0.tasks.spawn(async move { player.play().await });
    }

    pub fn append(&self, shots: Vec<Shot<Match>>, live: Rc<Match>) {
        let cues = shots.into_iter().map(|Shot { said, game }| Cue {
            said: Some(said),
            game,
        });
        let rest = Cue {
            said: None,
            game: live,
        };
        self.0.cues.borrow_mut().extend(cues.chain([rest]));
        self.0.more.take().fire();
        self.run();
    }

    pub fn hear(&self, event: &Event) {
        let player = &self.0;
        player.dice.hear(event);
        player.gate.hear(event);
        if matches!(event, Event::SkipDriveSequence) {
            player.skip.take().fire();
        }
        player.moments.follow(event);
        if player.pace.get() == Pace::Real {
            player.moments.announce(event);
        }
        self.run();
    }

    pub fn step(&self, delta_ms: f64) {
        self.0.clock.step(delta_ms.max(0.0));
        self.run();
    }

    pub fn run(&self) {
        self.0.tasks.run();
    }

    pub fn set_pace(&self, pace: Pace) {
        self.0.pace.set(pace);
        if pace == Pace::Skipped {
            self.0.hurry.take().fire();
        }
        self.run();
    }

    #[must_use]
    pub fn clock(&self) -> &Clock {
        &self.0.clock
    }

    #[must_use]
    pub fn dice(&self) -> Rc<DiceWatch> {
        Rc::clone(&self.0.dice)
    }

    pub fn spawn(&self, work: impl Future<Output: Outcome> + 'static) -> Task {
        self.0.tasks.spawn(work)
    }

    pub fn depart_pitch(&self, depart: impl FnOnce(f64) + 'static) {
        self.0.exits.depart(Box::new(depart));
    }

    #[must_use]
    pub fn is_caught_up(&self) -> bool {
        self.0.is_caught_up()
    }

    pub fn caught_up(&self) -> impl Future<Output = ()> + 'static {
        let player = Rc::clone(&self.0);
        async move { player.caught_up().await }
    }

    pub fn settled(&self, sprites: Sprites) -> impl Future<Output = ()> + 'static {
        let player = Rc::clone(&self.0);
        async move {
            player.caught_up().await;
            let deadline = player.clock.wait(SETTLE_WAIT_MS);
            race(player.screen_settled(sprites), deadline).await;
        }
    }

    #[must_use]
    pub fn is_resting(&self) -> bool {
        self.0.clock.is_resting() && self.0.tasks.is_resting()
    }

    pub fn close(&self) {
        self.0.cues.borrow_mut().clear();
        self.0.tasks.clear();
    }
}
