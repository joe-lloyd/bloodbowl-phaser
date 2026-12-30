use alloc::{borrow::ToOwned as _, format, rc::Rc, string::String, vec::Vec};

use domain::{
    commands::Command,
    engine::Engine,
    game::{Match, Rulebook},
    ids::TeamId,
    json::{Json, Record},
    restore::restore,
    state::words::Phase,
    wire::{Names, Wire},
};

use crate::{
    candidates::{Candidate, DecisionPoint, enumerate_decision},
    difficulty::{Table, Thinking},
    planner::{Manner, Planner, default_weight_file},
    playouts::{Cut, Deadline, Job, Opening, Playouts, Position, Time},
    search::{Declaring, Round, SearchOption, declare_options, openings_of},
};

#[derive(Clone, Default)]
pub struct Journal {
    base: Option<Match>,
    since: Vec<Command>,
}

impl Journal {
    pub fn note(&mut self, engine: &Engine, command: &Command) {
        let m = &engine.game;
        if m.pending.is_none() && !engine.is_suspended() {
            if m.phase != Phase::Play {
                self.base = None;
            } else if m.active.is_none() {
                self.base = Some(m.clone());
                self.since.clear();
            }
        }
        if self.base.is_some() {
            self.since.push(command.clone());
        }
    }

    fn root(&self, engine: &Engine) -> Result<(Json, &[Command]), String> {
        let m = &engine.game;
        if m.pending.is_none() && m.active.is_none() {
            return Ok((m.match_save(0)?, &[]));
        }
        let base = self
            .base
            .as_ref()
            .ok_or("the match was never at rest in this drive")?;
        Ok((base.match_save(0)?, &self.since))
    }
}

fn left_out(m: &Match, point: &DecisionPoint) -> Vec<Command> {
    let is_offered = |command: &Command| {
        point
            .candidates
            .iter()
            .any(|candidate| candidate.command == *command)
    };
    let all = enumerate_decision(m, None)
        .candidates
        .into_iter()
        .map(|candidate| candidate.command);
    all.filter(|command| !is_offered(command)).collect()
}

fn opening_json(opening: &Opening, names: &Names) -> Json {
    let index = i64::try_from(opening.index).unwrap_or(0);
    Json::Record(Record::from([
        ("index".to_owned(), Json::Whole(index)),
        ("command".to_owned(), opening.command.to_json(names)),
    ]))
}

pub fn search_request(
    journal: &Journal,
    table: Table,
    thinking: &Thinking,
) -> Result<Json, String> {
    let m = &table.engine.game;
    let names = m.names();
    let (save, since) = journal.root(table.engine)?;
    let openings = thinking.search.position.openings();
    Ok(Json::Record(Record::from([
        ("save".to_owned(), save),
        ("since".to_owned(), since.to_vec().to_json(&names)),
        ("us".to_owned(), table.point.team.to_json(&names)),
        (
            "leftOut".to_owned(),
            left_out(m, table.point).to_json(&names),
        ),
        (
            "openings".to_owned(),
            Json::List(
                openings
                    .iter()
                    .map(|opening| opening_json(opening, &names))
                    .collect(),
            ),
        ),
    ])))
}

fn field<T: Wire>(json: &Json, key: &str, names: &Names) -> Result<T, String> {
    T::from_json(json.get(key).unwrap_or(&Json::Null), names)
        .map_err(|problem| format!("{key}: {problem}"))
}

struct Asked {
    index: usize,
    command: Command,
}

fn asked(json: &Json, names: &Names) -> Result<Asked, String> {
    let index: i32 = field(json, "index", names)?;
    Ok(Asked {
        index: usize::try_from(index).map_err(|error| format!("{error}"))?,
        command: field(json, "command", names)?,
    })
}

fn rebuilt(request: &Json, rulebook: Rulebook) -> Result<Engine, String> {
    let game = restore(
        request.get("save").ok_or("the search has no save")?,
        rulebook,
    )?;
    let mut engine = Engine::new(game);
    let since: Vec<Command> = field(request, "since", &engine.game.names())?;
    for command in &since {
        engine.execute(command);
    }
    Ok(engine)
}

pub struct Crew {
    planner: Planner,
    playouts: Playouts,
    position: Option<Position>,
}

impl Default for Crew {
    fn default() -> Self {
        let file = Rc::new(default_weight_file());
        Self {
            planner: Planner::new(Rc::clone(&file), None, Manner::Quiet),
            playouts: Playouts::new(file, Cut::HandOver),
            position: None,
        }
    }
}

impl Crew {
    fn options(
        &mut self,
        engine: &Engine,
        (us, candidates): (TeamId, &[Candidate]),
        asked: &[Asked],
    ) -> Vec<SearchOption> {
        let m = &engine.game;
        if m.pending.is_some() {
            return asked
                .iter()
                .map(|asked| SearchOption::of(asked.index))
                .collect();
        }
        let (board, w) = (self.planner.board(m, us), self.planner.weights(m, us));
        declare_options(
            &Declaring {
                board,
                w,
                candidates,
            },
            asked.len(),
        )
    }

    pub fn open(&mut self, request: &Json, rulebook: Rulebook) -> Result<(), String> {
        self.position = None;
        let engine = rebuilt(request, rulebook)?;
        let names = engine.game.names();
        let us = field(request, "us", &names)?;
        let left_out: Vec<Command> = field(request, "leftOut", &names)?;
        let wanted = request
            .get("openings")
            .and_then(Json::list)
            .unwrap_or_default();
        let wanted: Vec<Asked> = wanted
            .iter()
            .map(|json| asked(json, &names))
            .collect::<Result<_, _>>()?;
        let mut candidates = enumerate_decision(&engine.game, None).candidates;
        candidates.retain(|candidate| !left_out.contains(&candidate.command));
        let options = self.options(&engine, (us, &candidates), &wanted);
        let openings = openings_of(&options, &candidates);
        let is_same = |(found, asked): (&Opening, &Asked)| {
            found.index == asked.index && found.command == asked.command
        };
        if openings.len() != wanted.len() || !openings.iter().zip(&wanted).all(is_same) {
            return Err("the search does not replay".into());
        }
        let position = Position::new(&engine, us, openings);
        self.playouts.open(&position);
        self.position = Some(position);
        Ok(())
    }

    pub fn score(&mut self, jobs: &[Job], deadline: &Deadline) -> Vec<Option<f64>> {
        let Some(position) = &self.position else {
            return jobs.iter().map(|_| None).collect();
        };
        let playouts = &mut self.playouts;
        let score = |job: &Job| {
            if deadline.time() == Time::Up {
                None
            } else {
                playouts.score(position, *job, deadline)
            }
        };
        jobs.iter().map(score).collect()
    }
}

fn slot_of(round: &Round, workers: usize, place: usize) -> usize {
    let (options, seeds) = (round.options.len(), round.seeds.len());
    if options < workers || options == 0 {
        return place.checked_rem(workers).unwrap_or(0);
    }
    let (seed, option) = (place / options, place % options);
    ((option * seeds + seed) * workers) / (options * seeds)
}

#[must_use]
pub fn shares(round: &Round, workers: usize) -> Vec<Vec<Job>> {
    let mut shares: Vec<Vec<Job>> = (0..workers).map(|_| Vec::new()).collect();
    for (place, job) in round.jobs().enumerate() {
        if let Some(share) = shares.get_mut(slot_of(round, workers, place)) {
            share.push(job);
        }
    }
    shares
}

#[must_use]
pub fn gathered(round: &Round, replies: &[Vec<Option<f64>>]) -> Vec<Vec<f64>> {
    let mut left: Vec<_> = replies.iter().map(|reply| reply.iter().copied()).collect();
    let mut next = |place| {
        left.get_mut(slot_of(round, replies.len(), place))
            .and_then(Iterator::next)
            .flatten()
    };
    let scores: Vec<Option<f64>> = round
        .jobs()
        .enumerate()
        .map(|(place, _)| next(place))
        .collect();
    let rows = scores.chunks(round.options.len().max(1));
    rows.filter_map(|row| row.iter().copied().collect())
        .collect()
}
