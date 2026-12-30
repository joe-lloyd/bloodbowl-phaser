use alloc::{rc::Rc, vec::Vec};

use domain::{
    commands::{Command, Move},
    engine::Engine,
    game::Match,
    ids::TeamId,
    state::words::Phase,
};

use crate::{
    activations::Activation,
    candidates::enumerate_decision,
    evaluate::{Receiver, drive_over_score, evaluate, hand_over_score},
    planner::{Manner, Planner},
    playout_memo::{KnownStep, PositionKey, StepId, TurnMemo, position_key},
    retained_plan::RetainedPlan,
    rng::{CoachRng, sample_seed},
    weight_file::WeightFile,
};

const PLAYOUT_COMMANDS: usize = 200;
const PAIR: usize = 2;

pub trait Clock {
    fn now(&self) -> f64;
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct StoppedClock;

impl Clock for StoppedClock {
    fn now(&self) -> f64 {
        0.0
    }
}

#[derive(Clone, Copy)]
pub struct Deadline<'c> {
    pub clock: &'c dyn Clock,
    pub at: Option<f64>,
}

impl Deadline<'_> {
    #[must_use]
    pub fn is_past(&self) -> bool {
        self.at.is_some_and(|at| self.clock.now() > at)
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Cut {
    HandOver,
    Never,
}

#[derive(Clone)]
pub struct Opening {
    pub index: usize,
    pub command: Command,
    pub plan: Option<Rc<Activation>>,
}

#[derive(Clone)]
pub struct Position {
    root: Engine,
    us: TeamId,
    openings: Vec<Opening>,
}

impl Position {
    #[must_use]
    pub fn new(engine: &Engine, us: TeamId, openings: Vec<Opening>) -> Self {
        let mut root = engine.clone();
        root.hush();
        Self { root, us, openings }
    }

    #[must_use]
    pub fn openings(&self) -> &[Opening] {
        &self.openings
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Job {
    pub option: usize,
    pub seed: u32,
}

#[derive(Clone, Copy)]
enum From {
    Opening(usize),
    Step(StepId),
}

#[derive(Clone, Copy)]
struct Trail {
    from: Option<From>,
    dice: i64,
}

struct Found {
    step: StepId,
    is_certain: bool,
}

pub struct Playouts {
    planner: Planner,
    memo: TurnMemo,
    first_steps: Vec<Option<StepId>>,
    cut: Cut,
}

struct Playout<'p, 'c> {
    position: &'p Position,
    engine: Engine,
    rng: CoachRng,
    trail: Trail,
    deadline: Deadline<'c>,
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum Stop {
    Drive,
    Reply,
}

fn has_scored(m: &Match, before: &Match, is_ours: impl Fn(TeamId) -> bool) -> bool {
    m.score.iter().any(|(team, now)| is_ours(team) && *now != before.score.count(team))
}

fn is_planned_cheaply(m: &Match, planner: &Planner) -> bool {
    m.pending.is_some()
        || (m.active.is_some() && planner.plan().is_some_and(RetainedPlan::does_travel))
}

impl Playout<'_, '_> {
    fn is_ours(&self) -> bool {
        self.engine.game.active_team == Some(self.position.us)
    }

    fn stop(&self, was_handed_over: bool) -> Option<Stop> {
        let m = &self.engine.game;
        if has_scored(m, &self.position.root.game, |_| true) || m.phase != Phase::Play {
            return Some(Stop::Drive);
        }
        (was_handed_over && self.is_ours() && m.pending.is_none()).then_some(Stop::Reply)
    }

    fn receiver(&self) -> Option<Receiver> {
        let us = self.position.us;
        let has_scored = |is_ours: &dyn Fn(TeamId) -> bool| {
            has_scored(&self.engine.game, &self.position.root.game, is_ours)
        };
        if has_scored(&|team| team == us) {
            return Some(Receiver::Them);
        }
        has_scored(&|team| team != us).then_some(Receiver::Us)
    }

    fn play(&mut self, commands: &[Command]) -> bool {
        commands.iter().fold(false, |was_refused, command| {
            let reply = self.engine.execute(command);
            was_refused || reply.refusal.is_some()
        })
    }
}

impl Playouts {
    #[must_use]
    pub fn new(file: Rc<WeightFile>, cut: Cut) -> Self {
        let planner = Planner::new(file, None, Manner::Quiet);
        Self { planner, memo: TurnMemo::default(), first_steps: Vec::new(), cut }
    }

    pub fn open(&mut self, position: &Position) {
        self.memo.open(&position.root.game);
        self.first_steps.clear();
        self.first_steps.resize(position.openings.len(), None);
    }

    pub fn score(&mut self, position: &Position, job: Job, deadline: Deadline) -> Option<f64> {
        let opening = position.openings.get(job.option)?;
        let mut engine = position.root.clone();
        engine.reseed(i64::from(job.seed));
        engine.execute(&opening.command);
        self.planner.keep(None);
        if let Some(plan) = &opening.plan {
            self.planner.remember(&engine.game, plan);
        }
        let mut playout = Playout {
            position,
            engine,
            rng: CoachRng::new(sample_seed(job.seed, opening.index)),
            trail: Trail { from: Some(From::Opening(job.option)), dice: i64::from(job.seed) },
            deadline,
        };
        let scored = self.finish(&mut playout);
        Some(scored.unwrap_or_else(|| evaluate(&self.planner.board(&playout.engine.game, position.us))))
    }

    fn finish(&mut self, playout: &mut Playout) -> Option<f64> {
        let root = &playout.position.root.game;
        let mut was_ours = root.active_team == Some(playout.position.us);
        let mut was_handed_over = false;
        for _ in 0..PLAYOUT_COMMANDS * root.teams.len() / PAIR {
            let is_ours = playout.is_ours();
            was_handed_over |= !is_ours;
            if playout.deadline.is_past() {
                return None;
            }
            if let Some(stop) = playout.stop(was_handed_over) {
                return self.stop_value(playout, stop);
            }
            if was_ours && !is_ours && self.cut == Cut::HandOver {
                let value = hand_over_score(&self.planner.board(&playout.engine.game, playout.position.us));
                if value.is_some() {
                    return value;
                }
            }
            was_ours = is_ours;
            if self.play_step(playout) {
                return None;
            }
        }
        None
    }

    fn stop_value(&self, playout: &Playout, stop: Stop) -> Option<f64> {
        if stop == Stop::Reply || self.cut == Cut::Never {
            return None;
        }
        let board = self.planner.board(&playout.engine.game, playout.position.us);
        drive_over_score(&board, playout.receiver())
    }

    fn next_of(&self, from: From) -> Option<StepId> {
        match from {
            From::Opening(option) => self.first_steps.get(option).copied().flatten(),
            From::Step(step) => self.memo.step(step).and_then(|step| step.next),
        }
    }

    fn link(&mut self, from: From, next: StepId) {
        match from {
            From::Opening(option) => {
                if let Some(first) = self.first_steps.get_mut(option) {
                    *first = Some(next);
                }
            }
            From::Step(step) => self.memo.link(step, next),
        }
    }

    fn play_step(&mut self, playout: &mut Playout) -> bool {
        let dice = playout.engine.game.dice.current();
        let from = playout.trail.from.filter(|_| playout.trail.dice == dice);
        let known = from.and_then(|from| self.next_of(from)).map(|step| Found { step, is_certain: true });
        let Some(Found { step, is_certain }) = known.or_else(|| self.step_here(playout)) else {
            return true;
        };
        if let Some(from) = from.filter(|_| is_certain) {
            self.link(from, step);
        }
        playout.trail = Trail { from: is_certain.then_some(From::Step(step)), dice };
        let Some(known) = self.memo.step(step) else {
            return true;
        };
        self.planner.keep(known.plan.clone());
        playout.play(&known.commands)
    }

    fn step_here(&mut self, playout: &mut Playout) -> Option<Found> {
        let key = self.key_here(&playout.engine.game);
        if let Some(step) = key.and_then(|key| self.memo.find(key)) {
            return Some(Found { step, is_certain: true });
        }
        let before = playout.rng.clone();
        let commands = self.chosen_commands(playout)?;
        let is_certain = playout.rng == before;
        let plan = self.planner.plan().map(RetainedPlan::plain);
        let step = self.memo.add(KnownStep { commands, plan, next: None });
        if let Some(key) = key.filter(|_| is_certain) {
            self.memo.place(key, step);
        }
        Some(Found { step, is_certain })
    }

    fn key_here(&self, m: &Match) -> Option<PositionKey> {
        if is_planned_cheaply(m, &self.planner) {
            return None;
        }
        let plan = self.planner.plan().filter(|_| m.active.is_some());
        Some(position_key(m, plan.map(RetainedPlan::key)))
    }

    fn chosen_commands(&mut self, playout: &mut Playout) -> Option<Vec<Command>> {
        let m = &playout.engine.game;
        let mut point = enumerate_decision(m, None);
        if point.candidates.is_empty() {
            return None;
        }
        let choice = self.planner.choose(m, &point, &mut playout.rng);
        if choice.index >= point.candidates.len() {
            return None;
        }
        let chosen = point.candidates.swap_remove(choice.index);
        let command = match (choice.open_path, chosen.command) {
            (Some(path), Command::Move(step)) => Command::Move(Move { path, ..step }),
            (_, command) => command,
        };
        Some([command].into_iter().chain(chosen.more).collect())
    }
}
