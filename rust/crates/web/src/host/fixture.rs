use std::rc::Rc;

use boundary::canonical;
use coach::{
    candidates::{Candidate, DecisionPoint, enumerate_decision},
    difficulty::{Coach, Level, Table},
    playouts::{Clock, StoppedClock},
    rng::CoachRng,
};
use domain::{
    commands::Command,
    engine::Engine,
    ids::TeamId,
    json::Json,
    state::words::{Phase, SubPhase},
};
use wasm_bindgen::{JsValue, prelude::wasm_bindgen};

use super::{
    create::fresh,
    rival::Rival,
    text::{failed, read},
};

struct Fixture {
    engine: Engine,
    coaches: Vec<Coach>,
    rng: CoachRng,
    clock: Rc<dyn Clock>,
    kicker: Option<TeamId>,
    refused: Vec<Candidate>,
}

impl Fixture {
    fn new(mut engine: Engine, seed: u32) -> Self {
        engine.hush();
        let coaches = engine
            .game
            .team_ids()
            .map(|_| Coach::new(Level::Planner))
            .collect();
        Self {
            engine,
            coaches,
            rng: CoachRng::new(seed),
            clock: Rc::new(StoppedClock),
            kicker: None,
            refused: Vec::new(),
        }
    }

    fn point(&mut self) -> DecisionPoint {
        let game = &self.engine.game;
        if game.sub_phase == Some(SubPhase::SetupKicking) {
            self.kicker = game.active_team;
        }
        let mut point = enumerate_decision(game, self.kicker);
        point
            .candidates
            .retain(|candidate| !self.refused.contains(candidate));
        point
    }

    fn advance(&mut self) -> Result<(), String> {
        let point = self.point();
        let coach = self
            .coaches
            .get_mut(point.team.place())
            .ok_or("Unknown fixture team")?;
        let table = Table {
            engine: &self.engine,
            point: &point,
        };
        let choice = coach.choose(table, &mut self.rng, &self.clock);
        let candidate = point
            .candidates
            .get(choice.index)
            .ok_or("No legal fixture action")?;
        for command in candidate.commands() {
            if self.engine.execute(command).refusal.is_some() {
                self.refused.push(candidate.clone());
                break;
            }
            if matches!(command, Command::KickBall(_)) {
                self.kicker = Some(point.team);
            }
            self.refused.clear();
        }
        Ok(())
    }

    fn finish(mut self) -> Result<Json, String> {
        for _ in 0..10_000 {
            if self.engine.game.phase == Phase::GameOver {
                return self.engine.game.match_save(0);
            }
            self.advance()?;
        }
        Err("The fixture exceeded its decision limit".into())
    }
}

#[wasm_bindgen]
impl Rival {
    #[wasm_bindgen(js_name = playFixture)]
    pub fn play_fixture(options: &str, seed: u32) -> Result<String, JsValue> {
        let engine = fresh(&read(options)?).map_err(failed)?;
        let result = Fixture::new(engine, seed).finish().map_err(failed)?;
        Ok(canonical(&result))
    }
}
