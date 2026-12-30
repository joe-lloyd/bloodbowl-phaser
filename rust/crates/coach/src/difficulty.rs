use alloc::{boxed::Box, rc::Rc, vec::Vec};

use domain::{engine::Engine, game::Match, state::words::Phase};

use crate::{
    candidates::DecisionPoint,
    coach_choice::CoachChoice,
    game_plans::STANDARD_VARIETY,
    plan_steps::note_for,
    planner::{Manner, Planner, default_weight_file},
    playouts::{Clock, Cut, Deadline, Job, Playouts, Position, Time},
    retained_plan::RetainedPlan,
    rng::CoachRng,
    search::{
        Declaring, Effort, HARD, LEGEND, Round, Search, SearchBudget, TimeBank, answer_options,
        declare_options, openings_of,
    },
    weight_file::WeightFile,
};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Level {
    Planner,
    Standard,
    Hard,
    Legend,
}

impl Level {
    #[must_use]
    pub const fn budget(self) -> Option<SearchBudget> {
        match self {
            Self::Planner | Self::Standard => None,
            Self::Hard => Some(HARD),
            Self::Legend => Some(LEGEND),
        }
    }
}

#[derive(Clone, Copy)]
pub struct Table<'t> {
    pub engine: &'t Engine,
    pub point: &'t DecisionPoint,
}

pub struct Thinking {
    pub search: Search,
    pub deadline_at: Option<f64>,
    started_at: f64,
    planned: Option<CoachChoice>,
}

pub enum Thought {
    Chosen(CoachChoice),
    Searching(Box<Thinking>),
}

pub struct Coach {
    planner: Planner,
    budget: Option<SearchBudget>,
    bank: TimeBank,
    playouts: Playouts,
}

fn is_searched(m: &Match, point: &DecisionPoint) -> bool {
    point.phase == Phase::Play && (m.pending.is_some() || m.active.is_none())
}

impl Coach {
    #[must_use]
    pub fn new(level: Level) -> Self {
        Self::tuned(level, default_weight_file())
    }

    #[must_use]
    pub fn tuned(level: Level, file: WeightFile) -> Self {
        let file = Rc::new(file);
        let variety = (level == Level::Standard).then_some(STANDARD_VARIETY);
        Self {
            planner: Planner::new(Rc::clone(&file), variety, Manner::Noting),
            budget: level.budget(),
            bank: TimeBank::default(),
            playouts: Playouts::new(file, Cut::HandOver),
        }
    }

    #[must_use]
    pub fn without_deadline(self) -> Self {
        Self {
            budget: self.budget.map(SearchBudget::without_deadline),
            ..self
        }
    }

    pub fn set_effort(&mut self, effort: Effort) {
        if let Some(budget) = &mut self.budget {
            budget.pair = effort;
            budget.arena = effort;
        }
    }

    #[must_use]
    pub fn carry_plan(&self) -> Option<RetainedPlan> {
        self.planner.plan().map(RetainedPlan::plain)
    }

    pub fn adopt_plan(&mut self, plan: Option<RetainedPlan>) {
        self.planner.keep(plan);
    }

    pub fn choose(
        &mut self,
        table: Table,
        rng: &mut CoachRng,
        clock: &Rc<dyn Clock>,
    ) -> CoachChoice {
        let mut thinking = match self.begin(table, rng, clock) {
            Thought::Chosen(choice) => return choice,
            Thought::Searching(thinking) => thinking,
        };
        let deadline = Deadline {
            clock: Rc::clone(clock),
            at: thinking.deadline_at,
        };
        self.playouts.open(&thinking.search.position);
        while let Some(round) = thinking.search.round() {
            let rows = self
                .playouts
                .rows(&thinking.search.position, round, &deadline);
            thinking.search.take(&rows, deadline.time());
        }
        self.finish(table, *thinking, clock)
    }

    pub fn begin(&mut self, table: Table, rng: &mut CoachRng, clock: &Rc<dyn Clock>) -> Thought {
        let m = &table.engine.game;
        if let Some(budget) = self.budget {
            self.bank.open_turn(m, &budget);
            if is_searched(m, table.point) {
                return self.search(table, (rng, clock), &budget);
            }
        }
        Thought::Chosen(self.planner.choose(m, table.point, rng))
    }

    fn search(
        &mut self,
        table: Table,
        (rng, clock): (&mut CoachRng, &Rc<dyn Clock>),
        budget: &SearchBudget,
    ) -> Thought {
        let (m, point) = (&table.engine.game, table.point);
        let effort = budget.effort(m);
        let planned = m
            .pending
            .as_ref()
            .map(|_| self.planner.choose(m, point, rng));
        let options = match &planned {
            Some(planned) if !table.engine.did_begin_in_play() => {
                return Thought::Chosen(planned.clone());
            }
            Some(planned) => answer_options(planned.index, point.candidates.len(), effort.options),
            None => {
                let (board, w) = (
                    self.planner.board(m, point.team),
                    self.planner.weights(m, point.team),
                );
                declare_options(
                    &Declaring {
                        board,
                        w,
                        candidates: &point.candidates,
                    },
                    effort.options,
                )
            }
        };
        if options.len() < 2 {
            return Thought::Chosen(planned.unwrap_or_else(|| self.planner.choose(m, point, rng)));
        }
        let position = Position::new(
            table.engine,
            point.team,
            openings_of(&options, &point.candidates),
        );
        let started_at = clock.now();
        let deadline_at = self.bank.deadline(budget, started_at);
        let search = Search::new(position, options, (effort.samples, rng));
        Thought::Searching(Box::new(Thinking {
            search,
            deadline_at,
            started_at,
            planned,
        }))
    }

    pub fn finish(
        &mut self,
        table: Table,
        thinking: Thinking,
        clock: &Rc<dyn Clock>,
    ) -> CoachChoice {
        if let Some(budget) = &self.budget {
            self.bank
                .close_search(budget, clock.now() - thinking.started_at);
        }
        let Some(best) = thinking.search.chosen() else {
            return thinking.planned.unwrap_or_default();
        };
        if let Some(activation) = &best.activation {
            self.planner.remember(&table.engine.game, activation);
            return CoachChoice {
                index: best.index,
                note: Some(note_for(activation)),
                ..CoachChoice::default()
            };
        }
        let same = thinking
            .planned
            .filter(|planned| planned.index == best.index);
        same.unwrap_or_else(|| CoachChoice {
            index: best.index,
            ..CoachChoice::default()
        })
    }
}

impl Playouts {
    fn rows(&mut self, position: &Position, round: &Round, deadline: &Deadline) -> Vec<Vec<f64>> {
        let mut rows = Vec::new();
        for &seed in &round.seeds {
            let mut row = Vec::new();
            for &option in &round.options {
                if deadline.time() == Time::Up {
                    return rows;
                }
                row.extend(self.score(position, Job { option, seed }, deadline));
            }
            rows.push(row);
        }
        rows
    }
}
