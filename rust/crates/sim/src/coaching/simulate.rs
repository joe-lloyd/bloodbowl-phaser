use std::{
    io::{self, Read as _},
    process::ExitCode,
    rc::Rc,
};

use boundary::{canonical, fnv1a, library, parse};
use coach::{
    candidates::{Candidate, CandidateKind, DecisionPoint, Label},
    coach_choice::CoachChoice,
    difficulty::{Coach, Level, Table},
    heuristic::heuristic_coach,
    planner::default_weight_file,
    playouts::{Clock, StoppedClock},
    random::random_coach,
    rng::CoachRng,
    weight_file::parse_weight_file,
};
use domain::{
    commands::{Command, StartSetup},
    game::Match,
    ids::TeamId,
    json::{Json, Record},
    state::words::Phase,
    wire::{Wire as _, field},
};

use super::Follower;
use crate::replay::say;

pub(super) enum Player {
    Random,
    Heuristic,
    Planner(Box<Coach>),
}

impl Player {
    pub(super) fn read(level: &str, file: Option<&Json>) -> Result<Self, String> {
        let level = match level {
            "random" if file.is_none() => return Ok(Self::Random),
            "heuristic" if file.is_none() => return Ok(Self::Heuristic),
            "random" | "heuristic" => return Err(format!("{level} does not use a weight file")),
            "planner" => Level::Planner,
            "standard" => Level::Standard,
            "hard" => Level::Hard,
            "legend" => Level::Legend,
            _ => return Err(format!("unknown level {level}")),
        };
        let weights = match file {
            Some(raw) => parse_weight_file(raw, &library().rosters)?,
            None => default_weight_file(),
        };
        Ok(Self::Planner(Box::new(
            Coach::tuned(level, weights).without_deadline(),
        )))
    }

    fn choose(&mut self, table: Table, dice: (&mut CoachRng, &Rc<dyn Clock>)) -> CoachChoice {
        let (rng, clock) = dice;
        match self {
            Self::Random => random_coach(table.point, rng),
            Self::Heuristic => heuristic_coach(&table.engine.game, table.point, rng),
            Self::Planner(coach) => coach.choose(table, rng, clock),
        }
    }
}

#[derive(Clone, Copy)]
pub(super) enum Route {
    Recorded,
    Planned,
}

pub(super) struct Simulation {
    follower: Follower,
    players: Vec<Player>,
    rng: CoachRng,
    clock: Rc<dyn Clock>,
    kicker: Option<TeamId>,
    commands: usize,
}

impl Simulation {
    pub(super) fn new(mut follower: Follower, players: Vec<Player>, seed: i64) -> Self {
        follower.engine.hush();
        let seed = u32::try_from(seed.rem_euclid(1_i64 << 32)).unwrap_or_default();
        Self {
            follower,
            players,
            rng: CoachRng::new(seed),
            clock: Rc::new(StoppedClock),
            kicker: None,
            commands: 0,
        }
    }

    pub(super) fn game(&self) -> &Match {
        &self.follower.engine.game
    }

    pub(super) fn finished(&self) -> bool {
        self.game().phase == Phase::GameOver
    }

    fn choice(&mut self, point: &mut DecisionPoint) -> Result<CoachChoice, String> {
        if let Some(team) = self.kicker.filter(|_| has_toss(point)) {
            let start = Command::StartSetup(StartSetup { kicking_team: team });
            point.candidates = Vec::from([Candidate::of(
                CandidateKind::Setup,
                start,
                Label::Plain("Start with the chosen kicker"),
            )]);
            return Ok(CoachChoice::default());
        }
        let player = self
            .players
            .get_mut(point.team.place())
            .ok_or("unknown deciding team")?;
        let table = Table {
            engine: &self.follower.engine,
            point,
        };
        Ok(player.choose(table, (&mut self.rng, &self.clock)))
    }

    pub(super) fn advance(&mut self, route: Route) -> Result<Option<CoachChoice>, String> {
        let mut point = self.follower.point();
        if point.candidates.is_empty() {
            return Ok(None);
        }
        let choice = self.choice(&mut point)?;
        let candidate = point
            .candidates
            .get(choice.index)
            .ok_or("coach chose a missing candidate")?;
        self.follower.choose(&point, choice.index);
        for command in candidate.commands() {
            let planned;
            let issued = match route {
                Route::Recorded => command,
                Route::Planned => {
                    planned = choice.routed(command);
                    &planned
                }
            };
            let reply = self.follower.engine.execute(issued);
            self.commands += 1;
            self.follower.settle(issued, &reply);
            if reply.refusal.is_some() {
                break;
            }
        }
        Ok(Some(choice))
    }

    fn record(&mut self, limit: usize) -> Result<Json, String> {
        let mut choices = Vec::new();
        while self.commands < limit && !self.finished() {
            let Some(choice) = self.advance(Route::Recorded)? else {
                break;
            };
            let index = i64::try_from(choice.index).map_err(|e| e.to_string())?;
            let mut row = vec![Json::Whole(index)];
            if let Some(note) = choice.note {
                row.push(Json::Text(note));
            }
            choices.push(Json::List(row));
        }
        let checksum = fnv1a(&canonical(&self.game().whole_state()));
        Ok(Json::Record(Record::from([
            ("choices".into(), Json::List(choices)),
            ("checksum".into(), Json::Text(checksum)),
        ])))
    }
}

fn has_toss(point: &DecisionPoint) -> bool {
    point
        .candidates
        .iter()
        .any(|c| matches!(c.command, Command::CoinFlip(_)))
}

fn read_player(json: &Json) -> Result<Player, String> {
    let level = json
        .get("level")
        .and_then(Json::text)
        .ok_or("missing coach level")?;
    Player::read(level, json.get("weights"))
}

fn opening(json: &Json) -> Result<Follower, String> {
    let mut follower = Follower::from_save(json.get("save").ok_or("missing save")?)?;
    for purchase in json
        .get("purchases")
        .and_then(Json::list)
        .unwrap_or_default()
    {
        let command = Command::from_json(purchase, &follower.engine.game.names())?;
        if let Some(reason) = follower.engine.execute(&command).refusal {
            return Err(reason);
        }
    }
    if json.get("inventory").is_some() {
        let inventory = field(json, "inventory", &follower.engine.game.names())?;
        if let Some(reason) = follower.engine.hold_inducements(inventory).refusal {
            return Err(reason);
        }
    }
    Ok(follower)
}

fn simulate(json: &Json) -> Result<Json, String> {
    let follower = opening(json)?;
    let seed = json
        .get("seed")
        .and_then(Json::whole)
        .ok_or("missing coach seed")?;
    let limit = json
        .get("limit")
        .and_then(Json::whole)
        .and_then(|n| usize::try_from(n).ok())
        .ok_or("invalid command budget")?;
    let sides = json
        .get("coaches")
        .and_then(Json::list)
        .ok_or("missing coaches")?;
    if sides.len() != follower.engine.game.teams.len() {
        return Err("give each team a coach".into());
    }
    let players = sides.iter().map(read_player).collect::<Result<_, _>>()?;
    let mut game = Simulation::new(follower, players, seed);
    game.kicker = json
        .get("kicker")
        .map(|key| TeamId::from_json(key, &game.game().names()))
        .transpose()?;
    game.record(limit)
}

fn request() -> Result<Json, String> {
    let mut text = String::new();
    io::stdin()
        .read_to_string(&mut text)
        .map_err(|e| e.to_string())?;
    simulate(&parse(&text)?)
}

pub(crate) fn run() -> ExitCode {
    match request() {
        Ok(reply) => {
            say(&canonical(&reply));
            ExitCode::SUCCESS
        }
        Err(error) => {
            say(&error);
            ExitCode::FAILURE
        }
    }
}
