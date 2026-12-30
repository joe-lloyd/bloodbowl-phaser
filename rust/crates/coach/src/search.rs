use alloc::{rc::Rc, vec::Vec};
use core::cmp::Ordering;

use domain::{game::Match, ids::TeamId, state::words::MatchType};

use crate::{
    activations::{Activation, ActivationsArgs, activations, plan_identity},
    board::Board,
    candidates::Candidate,
    plan_steps::{available_actions, declaration_index},
    playouts::{Job, Opening, Position, Time},
    razzle_choices::{RazzleArgs, RazzlePick, best_razzle},
    rng::{CoachRng, sample_seed},
    weights::Weights,
};

const PROBE_SAMPLES: usize = 2;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Effort {
    pub samples: usize,
    pub options: usize,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct SearchBudget {
    pub pair: Effort,
    pub arena: Effort,
    pub deadline_ms: Option<f64>,
}

pub const HARD: SearchBudget = SearchBudget {
    pair: Effort {
        samples: 8,
        options: 10,
    },
    arena: Effort {
        samples: 10,
        options: 8,
    },
    deadline_ms: Some(1500.0),
};

pub const LEGEND: SearchBudget = SearchBudget {
    pair: Effort {
        samples: 24,
        options: 10,
    },
    arena: Effort {
        samples: 24,
        options: 8,
    },
    deadline_ms: Some(4000.0),
};

impl SearchBudget {
    #[must_use]
    pub const fn without_deadline(self) -> Self {
        Self {
            deadline_ms: None,
            ..self
        }
    }

    #[must_use]
    pub fn effort(&self, m: &Match) -> Effort {
        if m.format.game_type == MatchType::Deathbowl {
            self.arena
        } else {
            self.pair
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
struct BankTurn {
    is_half2: bool,
    number: i32,
    team: Option<TeamId>,
}

#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct TimeBank {
    turn: Option<BankTurn>,
    saved_ms: f64,
}

impl TimeBank {
    pub fn open_turn(&mut self, m: &Match, budget: &SearchBudget) {
        let turn = BankTurn {
            is_half2: m.turn.is_half2,
            number: m.turn.number,
            team: m.turn.team,
        };
        if self.turn != Some(turn) {
            *self = Self {
                turn: Some(turn),
                saved_ms: budget.deadline_ms.unwrap_or(0.0),
            };
        }
    }

    #[must_use]
    pub fn deadline(&self, budget: &SearchBudget, started_at: f64) -> Option<f64> {
        budget
            .deadline_ms
            .map(|limit| started_at + limit + self.saved_ms.min(limit))
    }

    pub fn close_search(&mut self, budget: &SearchBudget, took_ms: f64) {
        if let Some(limit) = budget.deadline_ms {
            self.saved_ms = (self.saved_ms + limit - took_ms).max(0.0);
        }
    }
}

pub struct SearchOption {
    pub index: usize,
    pub activation: Option<Rc<Activation>>,
    pub cost: f64,
}

impl SearchOption {
    #[must_use]
    pub const fn of(index: usize) -> Self {
        Self {
            index,
            activation: None,
            cost: 0.0,
        }
    }
}

pub struct Declaring<'b, 'a> {
    pub board: Rc<Board<'a>>,
    pub w: Rc<Weights>,
    pub candidates: &'b [Candidate],
}

struct Pick {
    activation: Rc<Activation>,
    index: usize,
}

fn shortlist(asked: &Declaring, size: usize) -> Vec<Pick> {
    let found = activations(&ActivationsArgs {
        board: Rc::clone(&asked.board),
        w: Rc::clone(&asked.w),
        available: available_actions(asked.candidates).into(),
        skill_plans: true,
    });
    let mut seen = Vec::new();
    let mut picks = Vec::new();
    for activation in found {
        let identity = plan_identity(&activation);
        if seen.contains(&identity) {
            continue;
        }
        seen.push(identity);
        if let Some(index) = declaration_index(asked.candidates, &activation) {
            picks.push(Pick {
                activation: Rc::new(activation),
                index,
            });
        }
        if picks.len() >= size {
            break;
        }
    }
    picks
}

fn razzled(asked: &Declaring, picks: &[Pick]) -> Option<SearchOption> {
    let args = RazzleArgs {
        board: &asked.board,
        w: &asked.w,
        candidates: asked.candidates,
    };
    let own: Vec<RazzlePick> = picks
        .iter()
        .map(|pick| RazzlePick {
            activation: &pick.activation,
            index: pick.index,
        })
        .collect();
    let best = best_razzle(args, &own)?;
    let picked = picks
        .iter()
        .find(|pick| core::ptr::eq(Rc::as_ptr(&pick.activation), best.activation))?;
    Some(SearchOption {
        index: best.index,
        activation: Some(Rc::clone(&picked.activation)),
        cost: best.cost,
    })
}

#[must_use]
pub fn declare_options(asked: &Declaring, size: usize) -> Vec<SearchOption> {
    let picks = shortlist(asked, size);
    let razzle = razzled(asked, &picks);
    let kept = if razzle.is_some() {
        size.saturating_sub(1)
    } else {
        size
    };
    let plain = picks.into_iter().take(kept);
    let plain = plain.map(|pick| SearchOption {
        index: pick.index,
        activation: Some(pick.activation),
        cost: 0.0,
    });
    plain.chain(razzle).collect()
}

#[must_use]
pub fn answer_options(planned: usize, count: usize, size: usize) -> Vec<SearchOption> {
    let rivals = (0..count)
        .filter(|index| *index != planned)
        .take(size.saturating_sub(1));
    [planned]
        .into_iter()
        .chain(rivals)
        .map(SearchOption::of)
        .collect()
}

#[derive(Clone, Copy, Default)]
struct Score {
    total: f64,
    count: u32,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Round {
    pub options: Vec<usize>,
    pub seeds: Vec<u32>,
}

impl Round {
    pub fn jobs(&self) -> impl Iterator<Item = Job> {
        self.seeds
            .iter()
            .flat_map(|&seed| self.options.iter().map(move |&option| Job { option, seed }))
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Stage {
    Probe,
    Later(u32),
}

pub struct Search {
    pub position: Position,
    options: Vec<SearchOption>,
    scores: Vec<Score>,
    alive: Vec<usize>,
    round: Option<Round>,
    stage: Stage,
    base: u32,
    sampled: usize,
    samples: usize,
    chosen: usize,
}

fn is_tied(row: &[f64]) -> bool {
    row.iter()
        .zip(row.first().into_iter().cycle())
        .all(|(score, first)| score.partial_cmp(first) == Some(Ordering::Equal))
}

const BASELINE: usize = 0;

impl Search {
    #[must_use]
    pub fn new(
        position: Position,
        options: Vec<SearchOption>,
        (samples, rng): (usize, &mut CoachRng),
    ) -> Self {
        let mut search = Self {
            position,
            scores: Vec::from_iter(options.iter().map(|_| Score::default())),
            alive: (0..options.len()).collect(),
            options,
            round: None,
            stage: Stage::Probe,
            base: rng.seed(),
            sampled: 0,
            samples,
            chosen: BASELINE,
        };
        search.open_round(PROBE_SAMPLES.min(samples));
        search
    }

    #[must_use]
    pub const fn round(&self) -> Option<&Round> {
        self.round.as_ref()
    }

    #[must_use]
    pub fn chosen(&self) -> Option<&SearchOption> {
        self.options.get(self.chosen)
    }

    fn open_round(&mut self, count: usize) {
        let base = self.base;
        let seeds = (self.sampled..self.sampled.saturating_add(count))
            .map(|sample| sample_seed(base, sample));
        self.round = Some(Round {
            options: self.alive.clone(),
            seeds: seeds.collect(),
        });
        self.sampled = self.sampled.saturating_add(count);
    }

    fn mean(&self, option: usize) -> f64 {
        let score = self.scores.get(option).copied().unwrap_or_default();
        let cost = self.options.get(option).map_or(0.0, |option| option.cost);
        if score.count == 0 {
            f64::NEG_INFINITY
        } else {
            score.total / f64::from(score.count) - cost
        }
    }

    fn ranked(&self) -> Vec<usize> {
        let mut ranked = self.alive.clone();
        ranked.sort_by(|a, b| {
            self.mean(*b)
                .partial_cmp(&self.mean(*a))
                .unwrap_or(Ordering::Equal)
        });
        ranked
    }

    fn contenders(&self) -> Vec<usize> {
        let most = (self.alive.len() >> 1).max(1);
        let bar = self.mean(BASELINE);
        let kept = self
            .ranked()
            .into_iter()
            .take(most)
            .filter(|option| self.mean(*option) > bar);
        kept.chain([BASELINE]).collect()
    }

    fn settle(&mut self) {
        let rival = self.ranked().first().copied().unwrap_or(BASELINE);
        self.chosen = if self.mean(rival) > self.mean(BASELINE) {
            rival
        } else {
            BASELINE
        };
        self.round = None;
    }

    fn add(&mut self, round: &Round, rows: &[Vec<f64>]) {
        for row in rows {
            for (option, value) in round.options.iter().zip(row) {
                if let Some(score) = self.scores.get_mut(*option) {
                    score.total += value;
                    score.count = score.count.saturating_add(1);
                }
            }
        }
    }

    pub fn take(&mut self, rows: &[Vec<f64>], time: Time) {
        let Some(round) = self.round.take() else {
            return;
        };
        self.add(&round, rows);
        if rows.len() < round.seeds.len() {
            self.settle();
            return;
        }
        match self.stage {
            Stage::Probe if rows.iter().all(|row| is_tied(row)) => {}
            Stage::Probe => self.go_on(0, time),
            Stage::Later(number) => self.narrow(number, time),
        }
    }

    fn narrow(&mut self, number: u32, time: Time) {
        self.alive = self.contenders();
        if self.alive.len() == 2 && number > 0 {
            self.settle();
        } else {
            self.go_on(number.saturating_add(1), time);
        }
    }

    fn go_on(&mut self, number: u32, time: Time) {
        if self.alive.len() <= 1 || time == Time::Up {
            self.settle();
            return;
        }
        let first = self.samples.saturating_sub(PROBE_SAMPLES);
        self.stage = Stage::Later(number);
        self.open_round(if number == 0 {
            first
        } else {
            self.samples.saturating_mul(2)
        });
        if self
            .round
            .as_ref()
            .is_some_and(|round| round.seeds.is_empty())
        {
            self.take(&[], time);
        }
    }
}

#[must_use]
pub fn openings_of(options: &[SearchOption], candidates: &[Candidate]) -> Vec<Opening> {
    let opening = |option: &SearchOption| {
        let command = candidates.get(option.index)?.command.clone();
        Some(Opening {
            index: option.index,
            command,
            plan: option.activation.clone(),
        })
    };
    options.iter().filter_map(opening).collect()
}

#[cfg(test)]
mod tests {
    use super::{HARD, LEGEND, TimeBank};
    use crate::playouts::{Clock, Deadline, Time};
    use alloc::{rc::Rc, sync::Arc, vec::Vec};
    use core::cell::Cell;
    use domain::{
        game::{Library, Match, Rulebook},
        ids::TeamId,
        service::CALLS,
        variants::Format,
    };

    struct Timer(Cell<f64>);

    impl Clock for Timer {
        fn now(&self) -> f64 {
            self.0.get()
        }
    }

    fn kickoff() -> Match {
        let rules = Rulebook {
            calls: &CALLS,
            library: Arc::new(Library::default()),
        };
        Match::blank(rules, Format::of(None, None), (Vec::new(), Vec::new()))
    }

    #[test]
    fn search_borrows_up_to_one_budget_and_starts_fresh_each_turn() {
        let mut game = kickoff();
        let mut bank = TimeBank::default();
        bank.open_turn(&game, &HARD);
        assert_eq!(bank.deadline(&HARD, 50.0), Some(3050.0));
        bank.close_search(&HARD, 2500.0);
        bank.open_turn(&game, &HARD);
        assert_eq!(bank.deadline(&HARD, 2550.0), Some(4550.0));
        bank.close_search(&HARD, 2100.0);
        assert_eq!(bank.deadline(&HARD, 4650.0), Some(6150.0));
        game.turn.team = Some(TeamId::FIRST);
        bank.open_turn(&game, &HARD);
        assert_eq!(bank.deadline(&HARD, 4650.0), Some(7650.0));
        bank.close_search(&HARD, 1.0);
        assert_eq!(bank.deadline(&HARD, 4651.0), Some(7651.0));
        assert_eq!(bank.deadline(&HARD.without_deadline(), 10.0), None);
    }

    #[test]
    fn legend_can_finish_the_sample_at_the_deadline() {
        let timer = Rc::new(Timer(Cell::new(700.0)));
        let mut bank = TimeBank::default();
        bank.open_turn(&kickoff(), &LEGEND);
        let deadline = Deadline {
            clock: timer.clone(),
            at: bank.deadline(&LEGEND, timer.now()),
        };
        timer.0.set(8700.0);
        assert_eq!(deadline.time(), Time::Left);
        timer.0.set(8700.1);
        assert_eq!(deadline.time(), Time::Up);
    }
}
