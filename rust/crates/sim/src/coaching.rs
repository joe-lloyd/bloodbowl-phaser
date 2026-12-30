use std::{
    path::{Path, PathBuf},
    process::ExitCode,
    rc::Rc,
    time::Instant,
};

use boundary::{Decision, Recording, Step, canonical, library, parse, read_recording};
use coach::{
    candidates::{Candidate, DecisionPoint, enumerate_decision},
    coach_choice::CoachChoice,
    difficulty::{Coach, Level, Table, Thought},
    playouts::{Clock, Deadline, StoppedClock},
    rng::CoachRng,
    search_jobs::{Crew, Journal, gathered, search_request, shares},
};
use domain::{
    commands::Command,
    engine::{Engine, Reply},
    game::Match,
    ids::TeamId,
    restore::{Rulebook, restore},
    service::CALLS,
    state::words::{Phase, SubPhase},
    wire::Wire as _,
};

use crate::replay::say;

pub(crate) mod play;

struct Follower {
    engine: Engine,
    journal: Journal,
    kicking_team: Option<TeamId>,
    deciding_team: Option<TeamId>,
    chosen: Option<Candidate>,
    commands_left: usize,
    refused: Vec<Candidate>,
}

fn rulebook() -> Rulebook {
    Rulebook {
        calls: &CALLS,
        library: library(),
    }
}

fn does_the_same(one: &Candidate, other: &Candidate) -> bool {
    one.command == other.command && one.more == other.more
}

impl Follower {
    fn new(recording: &Recording) -> Result<Self, String> {
        let game = restore(&recording.save, rulebook())?;
        Ok(Self {
            engine: Engine::new(game),
            journal: Journal::default(),
            kicking_team: None,
            deciding_team: None,
            chosen: None,
            commands_left: 0,
            refused: Vec::new(),
        })
    }

    fn point(&mut self) -> DecisionPoint {
        let m = &self.engine.game;
        if m.teams.len() == 2 && m.sub_phase == Some(SubPhase::SetupKicking) {
            self.kicking_team = m.active_team;
        }
        let mut point = enumerate_decision(m, self.kicking_team);
        point.candidates.retain(|candidate| {
            !self
                .refused
                .iter()
                .any(|refused| does_the_same(refused, candidate))
        });
        self.deciding_team = Some(point.team);
        point
    }

    fn choose(&mut self, point: &DecisionPoint, index: usize) {
        self.chosen = point.candidates.get(index).cloned();
        self.commands_left = self
            .chosen
            .as_ref()
            .map_or(0, |chosen| chosen.commands().count());
    }

    fn settle(&mut self, command: &Command, reply: &Reply) {
        if self.commands_left == 0 {
            return;
        }
        self.commands_left -= 1;
        if reply.refusal.is_some() {
            self.commands_left = 0;
            self.refused.extend(self.chosen.take());
            return;
        }
        if matches!(command, Command::KickBall(_)) {
            self.kicking_team = self.deciding_team;
        }
        self.refused.clear();
    }

    fn step(&mut self, step: &Step) -> Result<(), String> {
        let command = Command::from_json(&step.command, &self.engine.game.names())?;
        self.journal.note(&self.engine, &command);
        let reply = self.engine.execute(&command);
        self.settle(&command, &reply);
        Ok(())
    }
}

fn told(m: &Match, point: &DecisionPoint, index: usize) -> String {
    point.candidates.get(index).map_or_else(
        || format!("{index} none"),
        |candidate| {
            format!(
                "{index} {} {:?}",
                candidate.label.text(m),
                candidate.command
            )
        },
    )
}

#[derive(Default)]
struct Count {
    same: usize,
    different: usize,
    notes: usize,
    first: Option<String>,
}

struct Asked<'a> {
    place: usize,
    decision: &'a Decision,
    point: &'a DecisionPoint,
}

impl Count {
    fn report(&mut self, name: &str, count: Self) -> bool {
        let Self {
            same,
            different,
            notes,
            first,
        } = count;
        let matches = different == 0 && notes == 0 && first.is_none();
        let word = if matches { "same" } else { "DIFFERENT" };
        say(&format!(
            "{word} {name}: {same} choices, {different} others, {notes} other notes"
        ));
        if let Some(detail) = first {
            say(&detail);
        }
        self.same += same;
        self.different += different;
        self.notes += notes;
        matches
    }

    fn note(&mut self, m: &Match, asked: &Asked, choice: &CoachChoice) {
        let Asked {
            place,
            decision,
            point,
        } = asked;
        if choice.index == decision.index {
            self.same += 1;
            self.notes += usize::from(choice.note != decision.note);
            return;
        }
        self.different += 1;
        self.first.get_or_insert_with(|| {
            let wanted = told(m, point, decision.index);
            let found = told(m, point, choice.index);
            let doing = (m.phase, m.pending.as_ref().map(domain::state::questions::Pending::word), m.active.as_ref());
            format!(
                "command {place}, {} at {doing:?}\n  wanted {wanted} ({:?})\n  found {found} ({:?})",
                decision.team, decision.note, choice.note
            )
        });
    }
}

fn level_of(name: &str) -> Level {
    if name.starts_with("hard") {
        Level::Hard
    } else {
        Level::Planner
    }
}

fn name_of(file: &Path) -> String {
    let name = file
        .file_stem()
        .map_or_default(|name| name.to_string_lossy().into_owned());
    name.trim_end_matches(".jsonl").to_owned()
}

fn advanced(seed: i64, drawn: usize) -> CoachRng {
    let mut rng = CoachRng::new(u32::try_from(seed).unwrap_or(0));
    for _ in 0..drawn {
        rng.draw();
    }
    rng
}

fn follow(
    file: &Path,
    mut watch: impl FnMut(&Follower, &Asked, CoachRng) -> Result<(), String>,
) -> Result<(), String> {
    let recording = read_recording(file)?;
    let mut follower = Follower::new(&recording)?;
    let seed = follower.engine.game.dice.initial();
    for (place, step) in recording.steps.iter().enumerate() {
        if let Some(decision) = &step.decision {
            let point = follower.point();
            if point.candidates.len() != decision.count {
                return Err(format!(
                    "command {place}: {} candidates, not {}",
                    point.candidates.len(),
                    decision.count
                ));
            }
            follower.choose(&point, decision.index);
            let asked = Asked {
                place,
                decision,
                point: &point,
            };
            watch(&follower, &asked, advanced(seed, decision.drawn))
                .map_err(|what| format!("command {place}: {what}"))?;
        }
        follower.step(step)?;
    }
    Ok(())
}

struct Side {
    level: Level,
    coach: Coach,
    clock: Rc<dyn Clock>,
    crews: Vec<Crew>,
}

impl Side {
    fn new(level: Level, workers: usize) -> Self {
        Self {
            level,
            coach: Coach::new(level).without_deadline(),
            clock: Rc::new(StoppedClock),
            crews: (0..workers).map(|_| Crew::default()).collect(),
        }
    }

    fn choose(
        &mut self,
        follower: &Follower,
        point: &DecisionPoint,
        rng: &mut CoachRng,
    ) -> Result<CoachChoice, String> {
        let table = Table {
            engine: &follower.engine,
            point,
        };
        if self.crews.is_empty() {
            return Ok(self.coach.choose(table, rng, &self.clock));
        }
        let plan = self.coach.carry_plan();
        self.coach = Coach::new(self.level).without_deadline();
        self.coach.adopt_plan(plan);
        let mut thinking = match self.coach.begin(table, rng, &self.clock) {
            Thought::Chosen(choice) => return Ok(choice),
            Thought::Searching(thinking) => thinking,
        };
        let request = parse(&canonical(&search_request(
            &follower.journal,
            table,
            &thinking,
        )?))?;
        for crew in &mut self.crews {
            crew.open(&request, rulebook())?;
        }
        let deadline = Deadline {
            clock: Rc::clone(&self.clock),
            at: None,
        };
        while let Some(round) = thinking.search.round() {
            let shares = shares(round, self.crews.len());
            let replies: Vec<_> = shares
                .iter()
                .zip(&mut self.crews)
                .map(|(jobs, crew)| crew.score(jobs, &deadline))
                .collect();
            let rows = gathered(round, &replies);
            thinking.search.take(&rows, deadline.time());
        }
        Ok(self.coach.finish(table, *thinking, &self.clock))
    }
}

fn compare(file: &Path, workers: usize) -> Result<Count, String> {
    let mut side = Side::new(level_of(&name_of(file)), workers);
    let mut count = Count::default();
    let mut ahead: Option<CoachRng> = None;
    follow(file, |follower, asked, mut rng| {
        if ahead.as_ref().is_some_and(|ahead| *ahead != rng) {
            count.first.get_or_insert_with(|| {
                format!("before command {} another number of draws", asked.place)
            });
        }
        let choice = side.choose(follower, asked.point, &mut rng)?;
        count.note(&follower.engine.game, asked, &choice);
        ahead = Some(rng);
        Ok(())
    })?;
    Ok(count)
}

pub(crate) fn compare_all(files: &[PathBuf], workers: usize) -> ExitCode {
    let mut total = Count::default();
    let mut is_broken = false;
    for file in files {
        let name = name_of(file);
        match compare(file, workers) {
            Ok(count) => {
                is_broken |= !total.report(&name, count);
            }
            Err(problem) => {
                is_broken = true;
                say(&format!("BROKEN {name}: {problem}"));
            }
        }
    }
    let Count {
        same,
        different,
        notes,
        ..
    } = total;
    say(&format!(
        "{same} of {} choices are the same, {notes} notes differ",
        same + different
    ));
    if different == 0 && !is_broken {
        ExitCode::SUCCESS
    } else {
        ExitCode::FAILURE
    }
}

fn micros(times: &[f64], share: f64) -> f64 {
    let last = f64::from(u32::try_from(times.len().saturating_sub(1)).unwrap_or(0));
    let place = (0..times.len())
        .find(|&place| f64::from(u32::try_from(place).unwrap_or(0)) >= last * share);
    place
        .and_then(|place| times.get(place))
        .copied()
        .unwrap_or(0.0)
}

fn summary(label: &str, times: &mut [f64]) {
    times.sort_by(f64::total_cmp);
    let count = f64::from(u32::try_from(times.len()).unwrap_or(1).max(1));
    let mean = times.iter().sum::<f64>() / count;
    say(&format!(
        "{label}: {count} decisions, median {:.0} us, 90th percentile {:.0} us, mean {mean:.0} us",
        micros(times, 0.5),
        micros(times, 0.9)
    ));
}

pub(crate) fn time_all(files: &[PathBuf]) -> ExitCode {
    let mut times = [Vec::new(), Vec::new(), Vec::new()];
    for file in files {
        let level = level_of(&name_of(file));
        let mut side = Side::new(level, 0);
        let outcome = follow(file, |follower, asked, mut rng| {
            let started = Instant::now();
            side.choose(follower, asked.point, &mut rng)?;
            let took = started.elapsed().as_secs_f64() * 1e6;
            let m = &follower.engine.game;
            let [declared, answered, planned] = &mut times;
            let list = match (level, m.phase, m.pending.is_some(), m.active.is_some()) {
                (Level::Hard, Phase::Play, false, false) => declared,
                (Level::Hard, Phase::Play, true, _) => answered,
                _ => planned,
            };
            list.push(took);
            Ok(())
        });
        if let Err(problem) = outcome {
            say(&format!("BROKEN {}: {problem}", name_of(file)));
            return ExitCode::FAILURE;
        }
    }
    for (label, times) in ["Hard, declaring", "Hard, answering", "planner"]
        .iter()
        .zip(&mut times)
    {
        summary(label, times);
    }
    ExitCode::SUCCESS
}
