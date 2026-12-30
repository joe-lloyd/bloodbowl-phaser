use alloc::{
    borrow::ToOwned as _,
    boxed::Box,
    rc::{Rc, Weak},
    string::String,
    vec::Vec,
};
use core::cell::{Cell, RefCell};

use domain::{
    commands::Command,
    engine::{Engine, Reply},
    events::{Event, NetworkCommandRejected, PresentationAcknowledged},
    game::{Flow, Match, Voice},
    ids::{PlayerId, TeamId},
    json::Json,
    managers::ball_manager::RehearsedKick,
    wire::Wire as _,
};

use super::{
    chance::Chance,
    device::{Device, Viewer},
    ears::{Ears, Listening, Rank},
    files::Files,
    keyboard::Keyboard,
    kits::{Kit, match_kits},
    surround::Surround,
};
use crate::{
    figures::Figures,
    playback::{Audience, Drawing, Playback},
    stage::{Contact, PointerInput, Stage},
};

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Outcome {
    Done,
    Refused(String),
    Later,
}

#[derive(Clone, Debug, PartialEq)]
pub enum Deed {
    Command(Command),
    BeginMatch,
    TossCoin,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Motion {
    Moving,
    Still,
}

pub struct Setting {
    pub stage: Stage,
    pub engine: Engine,
    pub files: Rc<dyn Files>,
    pub seed: u32,
}

type Page = Rc<dyn Fn(&Event)>;
type Desk = Rc<dyn Fn(&Command)>;
type Rest = Rc<dyn Fn()>;
type Witness = Rc<dyn Fn(&Deed)>;
type EachFrame = Rc<dyn Fn(f64) -> Motion>;
type Draws = Rc<dyn Fn() -> Drawing>;
type Hands = Rc<dyn Fn(&Contact)>;

struct Theatre {
    stage: Stage,
    playback: Playback,
    engine: RefCell<Engine>,
    live: RefCell<Rc<Match>>,
    seen: RefCell<Rc<Match>>,
    ears: Rc<Ears>,
    files: Rc<dyn Files>,
    page: RefCell<Option<Page>>,
    desk: RefCell<Option<Desk>>,
    rests: RefCell<Option<Rest>>,
    witness: RefCell<Option<Witness>>,
    frames: RefCell<Vec<EachFrame>>,
    draws: RefCell<Vec<Draws>>,
    contacts: RefCell<Vec<Hands>>,
    keyboard: Keyboard,
    surround: RefCell<Option<Rc<dyn Surround>>>,
    motion: Cell<Motion>,
    device: Cell<Device>,
    viewer: Cell<Viewer>,
    kits: RefCell<Vec<Kit>>,
    chance: Chance,
    figures: RefCell<Rc<Figures>>,
}

#[derive(Clone)]
pub struct Show(Rc<Theatre>);

impl Theatre {
    fn tell_board(&self, event: &Event) {
        self.ears.tell(event);
    }

    fn tell_page(&self, event: &Event) {
        let page = self.page.borrow().clone();
        if let Some(page) = page {
            page(event);
        }
    }
}

impl Audience for Theatre {
    fn see(&self, game: Rc<Match>) {
        self.seen.replace(game);
    }

    fn hear(&self, event: &Event) {
        self.tell_board(event);
        self.tell_page(event);
        self.playback.hear(event);
    }

    fn rest(&self) {
        let rests = self.rests.borrow().clone();
        if let Some(rests) = rests {
            rests();
        }
    }

    fn drawn(&self) -> Drawing {
        let drawings: Vec<Drawing> = self
            .draws
            .borrow()
            .clone()
            .iter()
            .map(|draws| draws())
            .collect();
        Box::pin(async move {
            for drawing in drawings {
                drawing.await;
            }
        })
    }
}

fn outcome_of(reply: Reply) -> Outcome {
    reply.refusal.map_or(Outcome::Done, Outcome::Refused)
}

fn rejected(game: &Match, command: &Command, reason: &str) -> Event {
    let names = game.names();
    let told = command.to_json(&names);
    let player = ["playerId", "attackerId"]
        .into_iter()
        .find_map(|key| PlayerId::from_json(told.get(key)?, &names).ok());
    let action = told.get("action").and_then(Json::text);
    Event::NetworkCommandRejected(NetworkCommandRejected {
        command_type: command.word().to_owned(),
        player,
        action: action.map(String::from),
        reason: reason.to_owned(),
    })
}

impl Show {
    #[must_use]
    pub fn new(setting: Setting) -> Self {
        let Setting {
            stage,
            mut engine,
            files,
            seed,
        } = setting;
        let shots = engine.take_shots();
        let live = Rc::new(engine.game.clone());
        let first = shots
            .first()
            .map_or_else(|| Rc::clone(&live), |shot| Rc::clone(&shot.game));
        let kits = match_kits(&live);
        let theatre = Rc::new_cyclic(|theatre: &Weak<Theatre>| Theatre {
            stage,
            playback: Playback::new(Weak::<Theatre>::clone(theatre)),
            engine: RefCell::new(engine),
            live: RefCell::new(Rc::clone(&live)),
            seen: RefCell::new(first),
            ears: Rc::default(),
            files,
            contacts: RefCell::default(),
            keyboard: Keyboard::default(),
            surround: RefCell::default(),
            page: RefCell::default(),
            desk: RefCell::default(),
            rests: RefCell::default(),
            witness: RefCell::default(),
            frames: RefCell::default(),
            draws: RefCell::default(),
            motion: Cell::new(Motion::Moving),
            device: Cell::default(),
            viewer: Cell::default(),
            kits: RefCell::new(kits),
            chance: Chance::new(seed),
            figures: RefCell::default(),
        });
        theatre.playback.append(shots, live);
        Self(theatre)
    }

    #[must_use]
    pub fn stage(&self) -> &Stage {
        &self.0.stage
    }

    #[must_use]
    pub fn playback(&self) -> &Playback {
        &self.0.playback
    }

    #[must_use]
    pub fn seen(&self) -> Rc<Match> {
        Rc::clone(&self.0.seen.borrow())
    }

    #[must_use]
    pub fn live(&self) -> Rc<Match> {
        Rc::clone(&self.0.live.borrow())
    }

    #[expect(clippy::must_use_candidate, reason = "A refusal is told to everybody")]
    pub fn command(&self, command: &Command) -> Outcome {
        let desk = self.0.desk.borrow().clone();
        if let Some(desk) = desk {
            desk(command);
            return Outcome::Later;
        }
        let outcome = self.execute(command);
        if let Outcome::Refused(reason) = &outcome {
            self.tell(&rejected(&self.live(), command, reason));
        }
        outcome
    }

    #[must_use]
    pub fn execute(&self, command: &Command) -> Outcome {
        self.witness(&Deed::Command(command.clone()));
        outcome_of(self.change_engine(|engine| engine.execute(command)))
    }

    pub fn begin_match(&self) -> Outcome {
        self.witness(&Deed::BeginMatch);
        outcome_of(self.change_engine(Engine::begin_match))
    }

    #[must_use]
    pub fn rehearse_kickoff(&self, kick: RehearsedKick) -> Outcome {
        outcome_of(self.change_engine(|engine| engine.rehearse_kickoff_event(kick)))
    }

    pub fn toss_coin(&self) -> Option<TeamId> {
        self.witness(&Deed::TossCoin);
        self.change_engine(Engine::toss_coin)
    }

    fn witness(&self, deed: &Deed) {
        let witness = self.0.witness.borrow().clone();
        if let Some(witness) = witness {
            witness(deed);
        }
    }

    fn change_engine<T>(&self, change: impl FnOnce(&mut Engine) -> T) -> T {
        let mut engine = self.0.engine.borrow_mut();
        let outcome = change(&mut engine);
        let shots = engine.take_shots();
        let live = Rc::new(engine.game.clone());
        drop(engine);
        self.0.live.replace(Rc::clone(&live));
        self.0.playback.append(shots, live);
        outcome
    }

    pub fn read_engine<T>(&self, read: impl FnOnce(&Engine) -> T) -> T {
        read(&self.0.engine.borrow())
    }

    pub fn resync(&self, engine: Engine) {
        self.0.engine.replace(engine);
        self.change_engine(|_| {});
    }

    pub fn rehearse(&self, act: impl FnOnce(&mut Match) -> Flow) {
        let mut copy = Match::clone(&self.live());
        copy.voice = Voice::Telling;
        copy.log.clear();
        if act(&mut copy).is_ok() {
            for event in core::mem::take(&mut copy.log) {
                self.tell(&event);
            }
        }
    }

    pub fn tell(&self, event: &Event) {
        self.0.hear(event);
    }

    pub fn hear_page(&self, event: &Event) {
        self.0.tell_board(event);
        self.0.playback.hear(event);
    }

    pub fn acknowledge(&self, id: &str) {
        self.tell(&Event::PresentationAcknowledged(PresentationAcknowledged {
            id: id.to_owned(),
        }));
    }

    pub fn listen(&self, rank: Rank, call: impl Fn(&Event) + 'static) {
        self.0.ears.add(rank, Rc::new(call));
    }

    pub fn listen_while(&self, rank: Rank, call: impl Fn(&Event) + 'static) -> Listening {
        self.0.ears.add_while(rank, Rc::new(call))
    }

    pub fn each_frame(&self, call: impl Fn(f64) -> Motion + 'static) {
        self.0.frames.borrow_mut().push(Rc::new(call));
    }

    pub fn board_drawn(&self) -> Drawing {
        self.0.drawn()
    }

    pub fn draws(&self, call: impl Fn() -> Drawing + 'static) {
        self.0.draws.borrow_mut().push(Rc::new(call));
    }

    pub fn on_contact(&self, call: impl Fn(&Contact) + 'static) {
        self.0.contacts.borrow_mut().push(Rc::new(call));
    }

    pub fn on_key(&self, call: impl Fn(&str) + 'static) {
        self.0.keyboard.listen(Rc::new(call));
    }

    pub fn touch(&self, input: &PointerInput) {
        for contact in self.0.stage.pointer(input) {
            for hand in self.0.contacts.borrow().clone() {
                hand(&contact);
            }
        }
    }

    pub fn press_key(&self, key: &str) {
        self.0.keyboard.press(key);
    }

    pub fn hold_key(&self, key: &str) {
        self.0.keyboard.hold(key);
    }

    pub fn let_go_of_key(&self, key: &str) {
        self.0.keyboard.let_go(key);
    }

    pub fn let_go_of_keys(&self) {
        self.0.keyboard.let_go_of_all();
    }

    #[must_use]
    pub fn is_held(&self, key: &str) -> bool {
        self.0.keyboard.is_held(key)
    }

    pub fn set_surround(&self, surround: Rc<dyn Surround>) {
        self.0.surround.replace(Some(surround));
    }

    #[must_use]
    pub fn surround(&self) -> Option<Rc<dyn Surround>> {
        self.0.surround.borrow().clone()
    }

    #[must_use]
    pub fn files(&self) -> Rc<dyn Files> {
        Rc::clone(&self.0.files)
    }

    pub fn set_page(&self, page: impl Fn(&Event) + 'static) {
        self.0.page.replace(Some(Rc::new(page)));
    }

    pub fn set_desk(&self, desk: impl Fn(&Command) + 'static) {
        self.0.desk.replace(Some(Rc::new(desk)));
    }

    pub fn set_witness(&self, witness: impl Fn(&Deed) + 'static) {
        self.0.witness.replace(Some(Rc::new(witness)));
    }

    pub fn set_rest(&self, rest: impl Fn() + 'static) {
        self.0.rests.replace(Some(Rc::new(rest)));
    }

    #[must_use]
    pub fn device(&self) -> Device {
        self.0.device.get()
    }

    pub fn set_device(&self, device: Device) {
        self.0.device.set(device);
    }

    #[must_use]
    pub fn viewer(&self) -> Viewer {
        self.0.viewer.get()
    }

    pub fn set_viewer(&self, viewer: Viewer) {
        self.0.viewer.set(viewer);
    }

    #[must_use]
    pub fn random(&self) -> f64 {
        self.0.chance.next()
    }

    #[must_use]
    pub fn kit_of(&self, team: TeamId) -> Kit {
        let kits = self.0.kits.borrow();
        kits.get(team.place()).copied().unwrap_or_default()
    }

    pub fn step(&self, delta_ms: f64) {
        self.0.playback.step(delta_ms);
        self.0.stage.step(delta_ms);
        let frames = self.0.frames.borrow().clone();
        let mut motion = Motion::Still;
        for frame in &frames {
            if frame(delta_ms * self.0.stage.speed()) == Motion::Moving {
                motion = Motion::Moving;
            }
        }
        self.0.motion.set(motion);
    }

    #[must_use]
    pub fn is_resting(&self) -> bool {
        let is_still = self.0.motion.get() == Motion::Still || self.0.stage.speed() == 0.0;
        is_still
            && self.0.keyboard.is_resting()
            && self.0.playback.is_resting()
            && self.0.stage.is_resting()
    }

    pub fn close(&self) {
        self.0.playback.close();
        self.0.ears.clear();
        self.0.page.take();
        self.0.desk.take();
        self.0.rests.take();
        self.0.witness.take();
        self.0.frames.borrow_mut().clear();
        self.0.draws.borrow_mut().clear();
        self.0.contacts.borrow_mut().clear();
        self.0.keyboard.clear();
        self.0.surround.take();
        self.0.stage.clear();
    }

    #[must_use]
    pub fn shared_files(&self) -> Rc<dyn Files> {
        Rc::clone(&self.0.files)
    }

    #[must_use]
    pub fn figures(&self) -> Rc<Figures> {
        Rc::clone(&self.0.figures.borrow())
    }

    pub fn set_figures(&self, figures: Figures) {
        self.0.figures.replace(Rc::new(figures));
    }
}
