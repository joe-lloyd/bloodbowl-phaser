use alloc::{rc::Rc, vec::Vec};
use core::cell::RefCell;

use domain::{
    commands::{Command, Move},
    engine::Engine,
    game::{Match, Replies},
    ids::TeamId,
    service::answers::answer_from,
    state::{questions::Answer, words::Phase},
    table::Table,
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

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Time {
    Left,
    Up,
}

#[derive(Clone)]
pub struct Deadline {
    pub clock: Rc<dyn Clock>,
    pub at: Option<f64>,
}

impl Deadline {
    #[must_use]
    pub fn time(&self) -> Time {
        if self.at.is_some_and(|at| self.clock.now() > at) {
            Time::Up
        } else {
            Time::Left
        }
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

#[derive(Clone, Copy)]
enum Ending {
    Worth(f64),
    Unfinished,
}

struct Playout {
    us: TeamId,
    score_before: Table<TeamId, i32>,
    opening_plan: Option<Rc<Activation>>,
    deadline: Deadline,
    rng: CoachRng,
    trail: Trail,
    steps_left: usize,
    was_ours: bool,
    was_handed_over: bool,
    ending: Option<Ending>,
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum Stop {
    Drive,
    Reply,
}

impl Playout {
    fn is_ours(&self, m: &Match) -> bool {
        m.active_team == Some(self.us)
    }

    fn has_scored(&self, m: &Match, does_count: impl Fn(TeamId) -> bool) -> bool {
        let mut scores = m.score.iter();
        scores.any(|(team, now)| does_count(team) && *now != self.score_before.count(team))
    }

    fn stop(&self, m: &Match) -> Option<Stop> {
        if m.phase != Phase::Play || self.has_scored(m, |_| true) {
            return Some(Stop::Drive);
        }
        let is_back = self.was_handed_over && self.is_ours(m) && m.pending.is_none();
        is_back.then_some(Stop::Reply)
    }

    fn receiver(&self, m: &Match) -> Option<Receiver> {
        if self.has_scored(m, |team| team == self.us) {
            return Some(Receiver::Them);
        }
        self.has_scored(m, |team| team != self.us)
            .then_some(Receiver::Us)
    }
}

fn is_planned_cheaply(m: &Match, planner: &Planner) -> bool {
    m.pending.is_some()
        || (m.active.is_some() && planner.plan().is_some_and(RetainedPlan::does_travel))
}

struct Mind {
    planner: Planner,
    memo: TurnMemo,
    first_steps: Vec<Option<StepId>>,
    cut: Cut,
}

impl Mind {
    fn stop_value(&self, playout: &Playout, (m, stop): (&Match, Stop)) -> Ending {
        if stop == Stop::Reply || self.cut == Cut::Never {
            return Ending::Unfinished;
        }
        let board = self.planner.board(m, playout.us);
        drive_over_score(&board, playout.receiver(m)).map_or(Ending::Unfinished, Ending::Worth)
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

    fn step(&mut self, playout: &mut Playout, m: &Match) -> Option<Rc<[Command]>> {
        let dice = m.dice.current();
        let from = playout.trail.from.filter(|_| playout.trail.dice == dice);
        let known = from.and_then(|from| self.next_of(from));
        let known = known.map(|step| Found {
            step,
            is_certain: true,
        });
        let Found { step, is_certain } = known.or_else(|| self.step_here(playout, m))?;
        if let Some(from) = from.filter(|_| is_certain) {
            self.link(from, step);
        }
        playout.trail = Trail {
            from: is_certain.then_some(From::Step(step)),
            dice,
        };
        let known = self.memo.step(step)?;
        self.planner.keep(known.plan.clone());
        Some(Rc::clone(&known.commands))
    }

    fn step_here(&mut self, playout: &mut Playout, m: &Match) -> Option<Found> {
        let key = self.key_here(m);
        if let Some(step) = key.and_then(|key| self.memo.find(key)) {
            return Some(Found {
                step,
                is_certain: true,
            });
        }
        let before = playout.rng.clone();
        let commands = self.chosen_commands(m, &mut playout.rng)?;
        let is_certain = playout.rng == before;
        let plan = self.planner.plan().map(RetainedPlan::plain);
        let step = self.memo.add(KnownStep {
            commands,
            plan,
            next: None,
        });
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

    fn chosen_commands(&mut self, m: &Match, rng: &mut CoachRng) -> Option<Rc<[Command]>> {
        let mut point = enumerate_decision(m, None);
        if point.candidates.is_empty() {
            return None;
        }
        let choice = self.planner.choose(m, &point, rng);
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

    fn go_on(&mut self, playout: &mut Playout, m: &Match) -> Result<Rc<[Command]>, Ending> {
        if let Some(plan) = playout.opening_plan.take() {
            self.planner.remember(m, &plan);
        }
        if playout.steps_left == 0 {
            return Err(Ending::Unfinished);
        }
        playout.steps_left = playout.steps_left.saturating_sub(1);
        let is_ours = playout.is_ours(m);
        playout.was_handed_over |= !is_ours;
        if playout.deadline.time() == Time::Up {
            return Err(Ending::Unfinished);
        }
        if let Some(stop) = playout.stop(m) {
            return Err(self.stop_value(playout, (m, stop)));
        }
        if playout.was_ours && !is_ours && self.cut == Cut::HandOver {
            let value = hand_over_score(&self.planner.board(m, playout.us));
            if let Some(value) = value {
                return Err(Ending::Worth(value));
            }
        }
        playout.was_ours = is_ours;
        self.step(playout, m).ok_or(Ending::Unfinished)
    }
}

struct Player {
    mind: RefCell<Mind>,
    playout: RefCell<Option<Playout>>,
}

impl Player {
    fn next(&self, m: &Match) -> Option<Rc<[Command]>> {
        let mut playout = self.playout.borrow_mut();
        let playout = playout
            .as_mut()
            .filter(|playout| playout.ending.is_none())?;
        match self.mind.borrow_mut().go_on(playout, m) {
            Ok(commands) => Some(commands),
            Err(ending) => {
                playout.ending = Some(ending);
                None
            }
        }
    }

    fn give_up(&self) {
        if let Some(playout) = self.playout.borrow_mut().as_mut() {
            playout.ending = Some(Ending::Unfinished);
        }
    }
}

impl Replies for Player {
    fn reply(&self, m: &Match) -> Option<Answer> {
        let commands = self.next(m)?;
        let (pending, command) = (m.pending.as_ref()?, commands.first()?);
        let answer = answer_from(&m.format, pending, command).ok();
        if answer.is_none() {
            self.give_up();
        }
        answer
    }
}

pub struct Playouts {
    player: Rc<Player>,
}

impl Playouts {
    #[must_use]
    pub fn new(file: Rc<WeightFile>, cut: Cut) -> Self {
        let mind = Mind {
            planner: Planner::new(file, None, Manner::Quiet),
            memo: TurnMemo::default(),
            first_steps: Vec::new(),
            cut,
        };
        let player = Player {
            mind: RefCell::new(mind),
            playout: RefCell::new(None),
        };
        Self {
            player: Rc::new(player),
        }
    }

    pub fn open(&mut self, position: &Position) {
        let mut mind = self.player.mind.borrow_mut();
        mind.memo.open(&position.root.game);
        mind.first_steps.clear();
        mind.first_steps.resize(position.openings.len(), None);
    }

    fn begin(&self, position: &Position, job: Job, deadline: &Deadline) -> Option<()> {
        let opening = position.openings.get(job.option)?;
        let root = &position.root.game;
        self.player.mind.borrow_mut().planner.keep(None);
        *self.player.playout.borrow_mut() = Some(Playout {
            us: position.us,
            score_before: root.score.clone(),
            opening_plan: opening.plan.clone(),
            deadline: deadline.clone(),
            rng: CoachRng::new(sample_seed(job.seed, opening.index)),
            trail: Trail {
                from: Some(From::Opening(job.option)),
                dice: i64::from(job.seed),
            },
            steps_left: PLAYOUT_COMMANDS * root.teams.len() / PAIR,
            was_ours: root.active_team == Some(position.us),
            was_handed_over: false,
            ending: None,
        });
        Some(())
    }

    pub fn score(&mut self, position: &Position, job: Job, deadline: &Deadline) -> Option<f64> {
        self.begin(position, job, deadline)?;
        let opening = position.openings.get(job.option)?;
        let replies: Rc<dyn Replies> = Rc::<Player>::clone(&self.player);
        let mut engine = position.root.clone();
        engine.reseed(i64::from(job.seed));
        engine.play(&opening.command, &replies);
        while let Some(commands) = self.player.next(&engine.game) {
            let refused = commands
                .iter()
                .filter(|command| engine.play(command, &replies).is_some());
            if refused.count() > 0 {
                self.player.give_up();
            }
        }
        let playout = self.player.playout.borrow_mut().take()?;
        Some(match playout.ending? {
            Ending::Worth(value) => value,
            Ending::Unfinished => {
                let board = self
                    .player
                    .mind
                    .borrow()
                    .planner
                    .board(&engine.game, position.us);
                evaluate(&board)
            }
        })
    }
}
