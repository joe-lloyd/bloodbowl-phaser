use std::{
    io::{self, BufRead, Read as _, Write},
    process::ExitCode,
    rc::Rc,
    time::Instant,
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
    search::{Effort, HARD},
    weight_file::parse_weight_file,
};
use domain::{
    commands::{Command, StartSetup},
    game::{Match, Voice},
    ids::TeamId,
    json::{Json, Record},
    state::words::{MatchType, Phase},
    wire::{Wire as _, field},
};

use super::{Follower, report::Report};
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
    report: Option<Report>,
}

impl Simulation {
    pub(super) fn new(mut follower: Follower, players: Vec<Player>, seed: i64) -> Self {
        if follower.engine.game.voice != Voice::Showing {
            follower.engine.hush();
        }
        let seed = u32::try_from(seed.rem_euclid(1_i64 << 32)).unwrap_or_default();
        Self {
            follower,
            players,
            rng: CoachRng::new(seed),
            clock: Rc::new(StoppedClock),
            kicker: None,
            commands: 0,
            report: None,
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
        let started = Instant::now();
        let choice = player.choose(table, (&mut self.rng, &self.clock));
        if let Some(report) = &mut self.report {
            report.thought(point.team, started.elapsed());
        }
        Ok(choice)
    }

    pub(super) fn advance(&mut self, route: Route) -> Result<Option<CoachChoice>, String> {
        let mut point = self.follower.point();
        if point.candidates.is_empty() {
            if let Some(report) = &mut self.report {
                report.empty(self.follower.selection.refused.len());
            }
            return Ok(None);
        }
        let choice = self.choice(&mut point)?;
        let candidate = point
            .candidates
            .get(choice.index)
            .ok_or("coach chose a missing candidate")?;
        if let Some(report) = &mut self.report {
            report.begin(&self.follower.engine.game, (&point, candidate));
        }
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
            if self.issue(issued) {
                break;
            }
        }
        Ok(Some(choice))
    }

    fn issue(&mut self, issued: &Command) -> bool {
        let before = self
            .report
            .as_ref()
            .map(|_| self.follower.engine.game.clone());
        let reply = self.follower.engine.execute(issued);
        if let (Some(report), Some(prior)) = (&mut self.report, before) {
            report.command(
                (&prior, &mut self.follower.engine),
                (issued, reply.refusal.as_ref()),
            );
        }
        self.commands += 1;
        self.follower.settle(issued, &reply);
        reply.refusal.is_some()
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
        let mut result = Record::from([
            ("choices".into(), Json::List(choices)),
            ("checksum".into(), Json::Text(checksum)),
        ]);
        if let Some(report) = self.report.take() {
            result.insert("report".into(), report.finish(self.game()));
        }
        Ok(Json::Record(result))
    }
}

fn has_toss(point: &DecisionPoint) -> bool {
    point
        .candidates
        .iter()
        .any(|c| matches!(c.command, Command::CoinFlip(_)))
}

fn effort(shape: &Json, default_options: usize) -> Result<Effort, String> {
    let samples = shape
        .get("samples")
        .and_then(Json::whole)
        .and_then(|n| usize::try_from(n).ok())
        .filter(|&n| n > 0)
        .ok_or("Hard needs a positive sample count")?;
    let options = if let Some(value) = shape.get("options") {
        value
            .whole()
            .and_then(|n| usize::try_from(n).ok())
            .filter(|&n| n >= 2)
            .ok_or("Hard needs two or more plays")?
    } else {
        default_options
    };
    Ok(Effort { samples, options })
}

fn read_player(json: &Json, default_options: usize) -> Result<Player, String> {
    let level = json
        .get("level")
        .and_then(Json::text)
        .ok_or("missing coach level")?;
    let mut player = Player::read(level, json.get("weights"))?;
    if let Some(shape) = json.get("shape") {
        let ("hard", Player::Planner(coach)) = (level, &mut player) else {
            return Err("only Hard accepts a search shape".into());
        };
        coach.set_effort(effort(shape, default_options)?);
    }
    Ok(player)
}

fn fresh(start: &Json) -> Result<Follower, String> {
    let game = boundary::opening_match(start)?;
    let begin = game.format.game_type == MatchType::Deathbowl
        && game.phase == Phase::Setup
        && start.get("scenario").is_none();
    let mut follower = Follower::from_match(game);
    if begin && let Some(reason) = follower.engine.begin_match().refusal {
        return Err(reason);
    }
    Ok(follower)
}

fn opening(json: &Json) -> Result<Follower, String> {
    let mut follower = match (json.get("start"), json.get("save")) {
        (Some(start), None) => fresh(start)?,
        (None, Some(save)) => Follower::from_save(save)?,
        _ => return Err("Supply either a new match or a saved match".into()),
    };
    if json.get("report").is_some() {
        follower.engine.game.voice = Voice::Showing;
    }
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
    let options = HARD.effort(&follower.engine.game).options;
    let players = sides
        .iter()
        .map(|side| read_player(side, options))
        .collect::<Result<_, _>>()?;
    let mut game = Simulation::new(follower, players, seed);
    game.kicker = json
        .get("kicker")
        .map(|key| TeamId::from_json(key, &game.game().names()))
        .transpose()?;
    if let Some(mode) = json.get("report").and_then(Json::text) {
        game.report = Some(Report::new(mode, sides.len()));
    }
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

fn serve(input: impl BufRead, mut output: impl Write) -> io::Result<()> {
    for line in input.lines() {
        let reply = parse(&line?)
            .and_then(|json| simulate(&json))
            .unwrap_or_else(|error| {
                Json::Record(Record::from([("error".into(), Json::Text(error))]))
            });
        writeln!(output, "{}", canonical(&reply))?;
        output.flush()?;
    }
    Ok(())
}

pub(crate) fn stream() -> ExitCode {
    match serve(io::stdin().lock(), io::stdout().lock()) {
        Ok(()) => ExitCode::SUCCESS,
        Err(_) => ExitCode::FAILURE,
    }
}

#[cfg(test)]
mod tests {
    use super::{parse, serve};

    #[test]
    fn one_error_reply_per_bad_request() -> Result<(), String> {
        let mut replies = Vec::new();
        serve(b"bad\n{}\n".as_slice(), &mut replies).map_err(|error| error.to_string())?;
        let text = String::from_utf8(replies).map_err(|error| error.to_string())?;
        let mut lines = text.lines();
        let bad = parse(lines.next().ok_or("no syntax error")?)?;
        let empty = parse(lines.next().ok_or("no opening error")?)?;
        assert!(bad.get("error").is_some());
        assert_ne!(bad, empty);
        assert!(empty.get("error").is_some());
        assert!(lines.next().is_none());
        Ok(())
    }
}
