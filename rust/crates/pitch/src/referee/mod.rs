mod actor;
mod clips;
mod coach;
mod court;
mod goblin;
mod marks;
mod official;
mod spots;

use alloc::{borrow::ToOwned as _, rc::Rc, vec::Vec};
use core::cell::{Cell, RefCell};

use domain::events::{Event, RefereeCall, RefereeScene};

use crate::{
    camera::CameraController,
    ground::CrewRoom,
    iso::grid_point_to_pixel,
    playback::race,
    players::{PlayerSprite, Players},
    show::{Show, on},
    stage::{Point, TextureId},
    tasks::{Moment, Stopped},
};
use court::Court;
use spots::Spots;

const KEY: &str = "referee";
const ATLAS: &str = "/sprites/referee/send-off.json";
const PICTURE: &str = "/sprites/referee/send-off.webp";
const FOUL_ROLL: &str = "Foul Armour Roll";
const CLOSER_MS: f64 = 500.0;
const LONGEST_LOAD_MS: f64 = 3000.0;

type Moved = Result<(), Stopped>;

pub(crate) struct Referee {
    show: Show,
    players: Rc<Players>,
    camera: Rc<CameraController>,
    court: RefCell<Option<Rc<Court>>>,
    loaded: RefCell<Option<Moment>>,
    next: RefCell<Moment>,
    is_close_up: Cell<bool>,
}

fn id_of(call: &RefereeCall) -> &str {
    match call {
        RefereeCall::Called(scene) | RefereeCall::Arguing(scene) | RefereeCall::Bribing(scene) => {
            &scene.presentation_id
        }
        RefereeCall::Argued(argued) => &argued.presentation_id,
        RefereeCall::Bribed(bribed) => &bribed.presentation_id,
        RefereeCall::Outcome(outcome) => &outcome.presentation_id,
    }
}

impl Referee {
    pub(crate) fn install(players: &Rc<Players>, camera: &Rc<CameraController>) {
        let show = &players.show;
        let referee = Rc::new(Self {
            show: show.clone(),
            players: Rc::clone(players),
            camera: Rc::clone(camera),
            court: RefCell::default(),
            loaded: RefCell::default(),
            next: RefCell::default(),
            is_close_up: Cell::default(),
        });
        let this = Rc::clone(&referee);
        on!(show, Handlers, Event::RefereeCall(call) => this.hear(call));
        let this = Rc::clone(&referee);
        on!(show, Handlers, Event::DiceRoll(roll) => {
            if roll.roll_type.starts_with(FOUL_ROLL) {
                this.art_soon();
            }
        });
        on!(show, Handlers, Event::GameStateRestored(_) => referee.clear());
    }

    fn load(&self) -> Moment {
        let known = self.loaded.borrow().clone();
        known.unwrap_or_else(|| {
            let loaded = Moment::new();
            self.loaded.replace(Some(loaded.clone()));
            let sheet = (ATLAS.to_owned(), PICTURE.to_owned());
            let load = CrewRoom::load_sheet(self.show.clone(), KEY.to_owned(), sheet);
            let arrived = loaded.clone();
            self.show.stage().spawn(async move {
                let found = load.await;
                debug_assert!(found.is_ok(), "The referee's art is there");
                arrived.fire();
            });
            loaded
        })
    }

    fn art_soon(&self) {
        if !self.show.device().has_reduced_motion {
            self.load();
        }
    }

    fn step_back(&self) -> bool {
        let was_close_up = self.is_close_up.replace(false);
        if was_close_up {
            self.camera.let_go_of_zoom();
        }
        was_close_up
    }

    fn clear(&self) {
        self.next.take().fire();
        self.step_back();
        if let Some(court) = self.court.take() {
            court.clear();
        }
    }

    fn hear(self: &Rc<Self>, call: &RefereeCall) {
        let next = Moment::new();
        self.next.replace(next.clone()).fire();
        let (this, call) = (Rc::clone(self), call.clone());
        self.show.stage().spawn(async move {
            let scene = async {
                this.play(&call).await.unwrap_or_default();
            };
            race(scene, next).await;
            this.show.acknowledge(id_of(&call));
        });
    }

    async fn play(&self, call: &RefereeCall) -> Moved {
        self.show.playback().dice().landed().await;
        if let RefereeCall::Called(scene) = call {
            return self.call(scene).await;
        }
        let Some(court) = self.court.borrow().clone() else {
            return Ok(());
        };
        match call {
            RefereeCall::Called(_) => Ok(()),
            RefereeCall::Arguing(_) => court.argue().await,
            RefereeCall::Argued(argued) => court.answer(argued.swayed).await,
            RefereeCall::Bribing(_) => court.offer_bribe().await,
            RefereeCall::Bribed(bribed) if bribed.works => court.take_bribe().await,
            RefereeCall::Bribed(_) => court.punch().await,
            RefereeCall::Outcome(_) => {
                self.court.take();
                if self.step_back() {
                    self.camera.fit_squares(&court.squares(), CLOSER_MS);
                }
                court.close();
                Ok(())
            }
        }
    }

    async fn art(&self) -> Option<TextureId> {
        if self.show.device().has_reduced_motion {
            return None;
        }
        let stage = self.show.stage();
        race(self.load(), stage.wait(LONGEST_LOAD_MS)).await;
        stage.texture(KEY)
    }

    async fn call(&self, scene: &RefereeScene) -> Moved {
        self.step_back();
        if let Some(last) = self.court.take() {
            last.clear();
        }
        let player = self.players.sprite(scene.player);
        let Some(player) = player.filter(|player| player.is_visible()) else {
            return Ok(());
        };
        player.motion().await;
        let Some(texture) = self.art().await else {
            return Ok(());
        };
        let spots = Spots::find(player.position(), self.middle(), &self.others(&player));
        let is_close_up = self.camera.close_up(&spots.squares(), CLOSER_MS);
        self.is_close_up.set(is_close_up);
        let court = Court::open(&self.show, texture, (player, scene.team, spots));
        self.court.replace(Some(Rc::clone(&court)));
        court.show_red_card().await
    }

    fn middle(&self) -> f64 {
        let layout = self.show.seen().format.layout;
        let half = |length: i8| f64::from(length) / 2.0;
        grid_point_to_pixel(half(layout.cols), half(layout.rows)).x
    }

    fn others(&self, player: &PlayerSprite) -> Vec<Point> {
        let sprites = self.players.sprites();
        let others = sprites.iter().filter(|other| other.id() != player.id());
        let seen = others.filter(|other| other.is_visible());
        seen.map(|other| other.position()).collect()
    }
}

#[cfg(test)]
mod tests;
