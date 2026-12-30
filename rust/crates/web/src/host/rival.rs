use std::{cell::RefCell, rc::Rc};

use boundary::{canonical, fnv1a};
use coach::{
    candidates::{Candidate, DecisionPoint, enumerate_decision},
    difficulty::{Coach, Level, Table},
    playouts::Clock,
    rng::CoachRng,
};
use domain::{
    commands::{Command, Move},
    engine::Engine,
    game::Match,
    ids::TeamId,
    json::{Json, Record},
    state::words::Phase,
    wire::Wire as _,
};
use pitch::show::Deed;
use wasm_bindgen::{JsValue, prelude::wasm_bindgen};

use super::{
    create::{fresh, resumed, resynced},
    text::{failed, read, read_deed},
};

struct WallClock;

impl Clock for WallClock {
    fn now(&self) -> f64 {
        js_sys::Date::now()
    }
}

struct Seat {
    engine: Engine,
    coach: Coach,
    rng: CoachRng,
    refused: Vec<Candidate>,
}

#[wasm_bindgen]
pub struct Rival {
    seat: RefCell<Seat>,
    clock: Rc<dyn Clock>,
}

fn level_of(name: &str) -> Level {
    match name {
        "legend" => Level::Legend,
        "hard" => Level::Hard,
        _ => Level::Standard,
    }
}

fn quiet(mut engine: Engine) -> Engine {
    engine.hush();
    engine
}

fn seated(engine: Engine, level: &str, seed: u32) -> Rival {
    Rival {
        seat: RefCell::new(Seat {
            engine: quiet(engine),
            coach: Coach::new(level_of(level)),
            rng: CoachRng::new(seed),
            refused: Vec::new(),
        }),
        clock: Rc::new(WallClock),
    }
}

fn kicking_team(game: &Match) -> Option<TeamId> {
    let is_kickoff = game.phase == Phase::Kickoff && game.teams.len() == 2;
    let mut teams = game.team_ids().filter(|_| is_kickoff);
    teams.find(|team| Some(*team) != game.active_team)
}

fn routed(command: &Command, path: Option<&Vec<domain::commands::MoveStep>>) -> Command {
    match (command, path) {
        (Command::Move(walk), Some(path)) => Command::Move(Move {
            path: path.clone(),
            ..walk.clone()
        }),
        _ => command.clone(),
    }
}

impl Seat {
    fn point(&self) -> DecisionPoint {
        let game = &self.engine.game;
        let mut point = enumerate_decision(game, kicking_team(game));
        point
            .candidates
            .retain(|candidate| !self.refused.contains(candidate));
        point
    }

    fn follow(&mut self, deed: &Deed) {
        match deed {
            Deed::Command(command) => {
                self.engine.execute(command);
            }
            Deed::BeginMatch => {
                self.engine.begin_match();
            }
            Deed::TossCoin => {
                self.engine.toss_coin();
            }
        }
    }

    fn choose(&mut self, clock: &Rc<dyn Clock>) -> Option<Json> {
        let point = self.point();
        let table = Table {
            engine: &self.engine,
            point: &point,
        };
        let choice = self.coach.choose(table, &mut self.rng, clock);
        let candidate = point
            .candidates
            .get(choice.index)
            .or_else(|| point.candidates.first())?;
        let game = &self.engine.game;
        let names = game.names();
        let commands = candidate
            .commands()
            .map(|command| routed(command, choice.path.as_ref()).to_json(&names))
            .collect();
        let told = Record::from([
            ("teamId".to_owned(), point.team.to_json(&names)),
            ("commands".to_owned(), Json::List(commands)),
            ("label".to_owned(), Json::Text(candidate.label.text(game))),
            ("note".to_owned(), choice.note.to_json(&names)),
        ]);
        self.refused.push(candidate.clone());
        Some(Json::Record(told))
    }
}

#[wasm_bindgen]
impl Rival {
    pub fn fresh(options: &str, level: &str, seed: u32) -> Result<Self, JsValue> {
        let engine = fresh(&read(options)?).map_err(failed)?;
        Ok(seated(engine, level, seed))
    }

    pub fn resume(save: &str, level: &str, seed: u32) -> Result<Self, JsValue> {
        let engine = resumed(&read(save)?).map_err(failed)?;
        Ok(seated(engine, level, seed))
    }

    pub fn resync(&self, state: &str) -> Result<(), JsValue> {
        let engine = resynced(&read(state)?).map_err(failed)?;
        self.seat.borrow_mut().engine = quiet(engine);
        Ok(())
    }

    pub fn follow(&self, deed: &str) -> Result<(), JsValue> {
        let seat = &mut *self.seat.borrow_mut();
        let deed = read_deed(deed, &seat.engine.game.names())?;
        seat.follow(&deed);
        Ok(())
    }

    #[must_use]
    pub fn checksum(&self) -> String {
        let state = self.seat.borrow().engine.game.whole_state();
        fnv1a(&canonical(&state))
    }

    #[wasm_bindgen(js_name = takeAccepted)]
    pub fn take_accepted(&self) {
        self.seat.borrow_mut().refused.clear();
    }

    #[must_use]
    pub fn choose(&self) -> Option<String> {
        let chosen = self.seat.borrow_mut().choose(&self.clock);
        chosen.as_ref().map(canonical)
    }
}
