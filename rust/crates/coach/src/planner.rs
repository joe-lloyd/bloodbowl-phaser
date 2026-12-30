use alloc::{rc::Rc, string::String, sync::Arc, vec::Vec};

use domain::{
    game::Match,
    ids::TeamId,
    kickoff::kick_record::kickoff_turn_of,
    legal::legal_actions,
    rules::awaiting_declaration::awaiting_declaration,
    state::{
        kick::KickoffTurn,
        questions::Pending,
        words::{Action, MatchType, Phase},
    },
};

use crate::{
    activation_context::{ContextArgs, context},
    activations::{
        Activation, ActivationsArgs, BlitzBlock, ContinuationPlansArgs, Intent, activations,
        actor_turn_left, continuation_plans, plan_identity,
    },
    available::{Available, ListedActions},
    board::{Board, FieldPlayer, carried_by, focus_ball, read_board},
    candidates::{Candidate, CandidateKind, DecisionPoint},
    coach_choice::CoachChoice,
    decisions::{DecideArgs, decide},
    desk::Desk,
    game_plans::{Choosing, GAME_PLANS, GamePlan, Variety, choose_plan},
    heuristic::heuristic_coach,
    kickoff_choices::{KickoffMove, PickArgs, TurnArgs, kick_choice, kickoff_move, kickoff_pick},
    plan_steps::{available_actions, declaration_index, next_step, note_for, place_of_kind},
    razzle_choices::{RazzleArgs, RazzlePick, razzle_index},
    retained_plan::RetainedPlan,
    rng::CoachRng,
    route_ahead::{route_ahead, with_open_path},
    routes::Route,
    setup_choice::setup_choice,
    weight_file::WeightFile,
    weights::{DEFAULT_WEIGHTS, Override, Weights, game_type_weights},
};

const JUST_AS_GOOD: f64 = 1e-9;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Manner {
    Noting,
    Quiet,
}

#[derive(Clone)]
struct Fitted {
    game_type: MatchType,
    roster: Arc<str>,
    weights: Rc<Weights>,
}

#[derive(Clone)]
pub struct Planner {
    file: Rc<WeightFile>,
    variety: Option<Variety>,
    plan: Option<&'static GamePlan>,
    memory: Option<RetainedPlan>,
    desk: Rc<Desk>,
    fitted: Vec<Fitted>,
    manner: Manner,
}

#[must_use]
pub const fn default_weight_file() -> WeightFile {
    WeightFile {
        weights: DEFAULT_WEIGHTS,
        rosters: None,
        game_types: None,
    }
}

struct Asked<'b, 'a> {
    board: Rc<Board<'a>>,
    w: Rc<Weights>,
    candidates: &'b [Candidate],
}

struct Acting<'b, 'a> {
    asked: &'b Asked<'b, 'a>,
    actor: &'b FieldPlayer,
    action: Action,
}

fn at(index: usize) -> CoachChoice {
    CoachChoice {
        index,
        ..CoachChoice::default()
    }
}

fn others_available<'a>(m: &Match, actor: &FieldPlayer) -> Available<'a> {
    let others = legal_actions(m)
        .players
        .into_iter()
        .filter(|entry| entry.player != actor.id);
    others
        .map(|entry| (entry.player, entry.actions))
        .collect::<ListedActions>()
        .into()
}

fn is_blitz_block_used(m: &Match, actor: &FieldPlayer) -> bool {
    m.active.as_ref().is_some_and(|active| {
        active.player == actor.id
            && active.action == Some(Action::Blitz)
            && active.blitz_block_used == Some(true)
    })
}

impl<'a> Acting<'_, 'a> {
    fn continuation_args(&self) -> ContinuationPlansArgs<'a> {
        let Asked { board, w, .. } = self.asked;
        let m: &'a Match = board.game;
        let own = self.actor.clone();
        ContinuationPlansArgs {
            board: Rc::clone(board),
            w: Rc::clone(w),
            player: self.actor.clone(),
            action: self.action,
            blitz_block: if is_blitz_block_used(m, self.actor) {
                BlitzBlock::Used
            } else {
                BlitzBlock::Ahead
            },
            available: Available::later(move || others_available(m, &own)),
            skill_plans: true,
            turn_left: None,
        }
    }

    fn is_done(&self, intent: &Intent) -> bool {
        let board = &self.asked.board;
        if let Intent::Score { route }
        | Intent::Carrier { route }
        | Intent::Reposition { route, .. } = intent
        {
            return self.actor.at == route.to;
        }
        matches!(intent, Intent::Fumblerooski { .. }) && carried_by(board, self.actor.id).is_none()
    }

    fn open_route(&self, intent: &Intent, planned: &Route) -> Option<Route> {
        let Asked { board, w, .. } = self.asked;
        let held = carried_by(board, self.actor.id);
        let c = context(ContextArgs {
            board: held.map_or_else(|| Rc::clone(board), |held| focus_ball(board, held.id())),
            w: Rc::clone(w),
            available: ListedActions::default().into(),
            skill_plans: true,
        });
        let is_reposition = matches!(intent, Intent::Reposition { .. });
        let routes = if is_reposition {
            c.move_routes(self.actor)
        } else {
            c.routes(self.actor)
        };
        let route = routes.get(planned.to)?;
        (route.chance() + JUST_AS_GOOD >= planned.chance()).then(|| route.clone())
    }
}

fn with_route(plan: &Activation, actor: &FieldPlayer, route: &Route) -> Activation {
    let mut resumed = plan.clone();
    resumed.player = actor.clone();
    resumed.rolls = route.rolls();
    if let Some(held) = resumed.intent.route_mut() {
        held.clone_from(route);
    }
    resumed
}

struct Choice {
    activation: Activation,
    index: usize,
}

fn declarable(asked: &Asked, limit: usize) -> Vec<Choice> {
    let plans = activations(&ActivationsArgs {
        board: Rc::clone(&asked.board),
        w: Rc::clone(&asked.w),
        available: available_actions(asked.candidates).into(),
        skill_plans: true,
    });
    let choice = |activation| {
        Some(Choice {
            index: declaration_index(asked.candidates, &activation)?,
            activation,
        })
    };
    plans.into_iter().filter_map(choice).take(limit).collect()
}

fn ending(candidates: &[Candidate]) -> Option<CoachChoice> {
    let is_end = |candidate: &Candidate| {
        matches!(
            candidate.kind,
            CandidateKind::EndTurn | CandidateKind::EndActivation
        )
    };
    candidates.iter().position(is_end).map(at)
}

fn named<K>(
    known: Option<&Vec<(K, Vec<Override>)>>,
    is_wanted: impl Fn(&K) -> bool,
) -> Option<&[Override]> {
    known?
        .iter()
        .find(|(name, _)| is_wanted(name))
        .map(|(_, own)| own.as_slice())
}

impl Planner {
    #[must_use]
    pub fn new(file: Rc<WeightFile>, variety: Option<Variety>, manner: Manner) -> Self {
        Self {
            file,
            variety,
            plan: None,
            memory: None,
            desk: Rc::default(),
            fitted: Vec::new(),
            manner,
        }
    }

    #[must_use]
    pub const fn plan(&self) -> Option<&RetainedPlan> {
        self.memory.as_ref()
    }

    pub fn keep(&mut self, plan: Option<RetainedPlan>) {
        self.memory = plan;
    }

    pub fn remember(&mut self, m: &Match, activation: &Rc<Activation>) {
        let board = self.board(m, activation.player.team);
        self.memory = Some(RetainedPlan::of(&board, Rc::clone(activation)));
    }

    #[must_use]
    pub fn board<'a>(&self, m: &'a Match, us: TeamId) -> Rc<Board<'a>> {
        Rc::new(read_board(m, us, &self.desk))
    }

    fn fit(&self, game_type: MatchType, roster: &str) -> Weights {
        let WeightFile {
            weights,
            rosters,
            game_types,
        } = &*self.file;
        let typed = match game_types {
            Some(_) => named(game_types.as_ref(), |known| *known == game_type).unwrap_or_default(),
            None => game_type_weights(game_type),
        };
        let own = named(rosters.as_ref(), |known: &String| *known == *roster).unwrap_or_default();
        let planned = self.plan.map_or_default(|plan| plan.weights);
        weights.with(typed).with(own).with(planned)
    }

    pub fn weights(&mut self, m: &Match, team: TeamId) -> Rc<Weights> {
        let game_type = m.format.game_type;
        let roster = m
            .find_team(team)
            .map_or_else(|| Arc::from(""), |team| Arc::clone(&team.card.roster));
        let known = self
            .fitted
            .iter()
            .find(|known| known.game_type == game_type && known.roster == roster);
        if let Some(known) = known {
            return Rc::clone(&known.weights);
        }
        let weights = Rc::new(self.fit(game_type, &roster));
        self.fitted.push(Fitted {
            game_type,
            roster,
            weights: Rc::clone(&weights),
        });
        weights
    }

    pub fn choose(&mut self, m: &Match, point: &DecisionPoint, rng: &mut CoachRng) -> CoachChoice {
        if self.variety.is_some() && self.plan.is_none() {
            self.plan = rng.pick(&GAME_PLANS);
        }
        self.plan_choice(m, point, rng)
            .unwrap_or_else(|| heuristic_coach(m, point, rng))
    }

    fn plan_choice(
        &mut self,
        m: &Match,
        point: &DecisionPoint,
        rng: &mut CoachRng,
    ) -> Option<CoachChoice> {
        if m.pending.is_none() && point.phase == Phase::Setup {
            return setup_choice(m, point, rng);
        }
        let (board, w) = (self.board(m, point.team), self.weights(m, point.team));
        let asked = Asked {
            board,
            w,
            candidates: &point.candidates,
        };
        if let Some(pending) = &m.pending {
            return self.pending_choice(&asked, pending);
        }
        match point.phase {
            Phase::Kickoff => kickoff_choice(&asked),
            Phase::Play => self.play_choice(&asked, rng),
            Phase::Setup
            | Phase::SandboxIdle
            | Phase::Touchdown
            | Phase::Halftime
            | Phase::GameOver => None,
        }
    }

    fn pending_choice(&self, asked: &Asked, pending: &Pending) -> Option<CoachChoice> {
        let Asked {
            board,
            w,
            candidates,
        } = asked;
        if let Pending::KickoffEvent(pending) = pending {
            return Some(kickoff_pick(PickArgs { board, w, pending }, candidates));
        }
        let planned = self.memory.as_ref().map(|held| &*held.activation);
        decide(DecideArgs {
            board,
            w,
            pending,
            candidates,
            skill_plans: true,
            planned,
        })
        .map(at)
    }

    fn play_choice(&mut self, asked: &Asked, rng: &mut CoachRng) -> Option<CoachChoice> {
        let m = asked.board.game;
        let acting = m
            .active
            .as_ref()
            .filter(|active| !awaiting_declaration(m, active.player))
            .and_then(|active| {
                let actor = asked
                    .board
                    .ours()
                    .iter()
                    .find(|player| player.id == active.player)?;
                Some(Acting {
                    asked,
                    actor,
                    action: active.action?,
                })
            });
        if let Some(acting) = acting {
            return self.active_choice(&acting);
        }
        self.memory = None;
        self.declare_choice(asked, rng)
    }

    fn declare_choice(&mut self, asked: &Asked, rng: &mut CoachRng) -> Option<CoachChoice> {
        let Asked {
            board,
            w,
            candidates,
        } = asked;
        let choosing = self.variety.zip(self.plan);
        let mut options = declarable(asked, if choosing.is_some() { usize::MAX } else { 1 });
        if options.is_empty() {
            return ending(candidates);
        }
        let place = choosing.map_or(Some(0), |(variety, plan)| {
            let choosing = Choosing { plan, variety, rng };
            let chosen = choose_plan(&options, |option| &option.activation, choosing)?;
            options
                .iter()
                .position(|option| core::ptr::eq(option, chosen))
        })?;
        let Choice { activation, index } = options.swap_remove(place);
        let args = RazzleArgs {
            board,
            w,
            candidates,
        };
        let index = razzle_index(
            args,
            RazzlePick {
                activation: &activation,
                index,
            },
        );
        let note = self.note(&activation);
        self.memory = Some(RetainedPlan::of(board, Rc::new(activation)));
        Some(CoachChoice {
            index,
            note,
            ..CoachChoice::default()
        })
    }

    fn note(&self, plan: &Activation) -> Option<String> {
        (self.manner == Manner::Noting).then(|| note_for(plan))
    }

    fn step_choice(&self, asked: &Asked, plan: &Activation) -> Option<CoachChoice> {
        let index = next_step(asked.candidates, plan)?;
        let step = asked.candidates.get(index)?;
        let path = route_ahead(&asked.board.game.format, plan, step);
        Some(CoachChoice {
            index,
            note: self.note(plan),
            path,
            open_path: None,
        })
    }

    fn active_choice(&mut self, acting: &Acting) -> Option<CoachChoice> {
        let who = (acting.actor.id, acting.action);
        let stored = self
            .memory
            .clone()
            .filter(|held| held.is_current(&acting.asked.board, who));
        let mut plans = None;
        if let Some(stored) = &stored {
            let choice = self.retained_step(acting, stored, &mut plans);
            if choice.is_some() {
                return choice;
            }
            self.memory = None;
        }
        let plans = plans.unwrap_or_else(|| self.activation_plans(acting, stored.as_ref()));
        let step = plans
            .first()
            .and_then(|plan| self.step_choice(acting.asked, plan));
        step.or_else(|| {
            place_of_kind(acting.asked.candidates, CandidateKind::EndActivation).map(at)
        })
    }

    fn retained_step(
        &mut self,
        acting: &Acting,
        stored: &RetainedPlan,
        plans: &mut Option<Vec<Activation>>,
    ) -> Option<CoachChoice> {
        let plan = &*stored.activation;
        if acting.is_done(&plan.intent) {
            let end = place_of_kind(acting.asked.candidates, CandidateKind::EndActivation)?;
            return Some(CoachChoice {
                note: self.note(plan),
                ..at(end)
            });
        }
        let Some(planned) = plan.intent.route().filter(|_| stored.does_travel()) else {
            let own = plans.insert(self.activation_plans(acting, Some(stored)));
            let resumed = own
                .iter()
                .find(|option| plan_identity(option) == plan_identity(plan))?;
            return self.step_choice(acting.asked, resumed);
        };
        let route = acting.open_route(&plan.intent, planned)?;
        let step = self.step_choice(acting.asked, &with_route(plan, acting.actor, &route))?;
        Some(with_open_path(step, &route))
    }

    fn activation_plans(
        &mut self,
        acting: &Acting,
        current: Option<&RetainedPlan>,
    ) -> Vec<Activation> {
        let args = acting.continuation_args();
        let Some(current) = current.filter(|_| args.board.balls.is_single()) else {
            return continuation_plans(&args);
        };
        let turn_left = current.turn_left.unwrap_or_else(|| actor_turn_left(&args));
        if current.turn_left.is_none() {
            self.memory = Some(current.with_turn_left(turn_left));
        }
        continuation_plans(&ContinuationPlansArgs {
            turn_left: Some(turn_left),
            ..args
        })
    }
}

fn kickoff_choice(asked: &Asked) -> Option<CoachChoice> {
    let Asked {
        board,
        w,
        candidates,
    } = asked;
    match kickoff_turn_of(board.game) {
        Some(turn) => kickoff_turn_choice(asked, turn),
        None => kick_choice(board, candidates, w),
    }
}

fn kickoff_turn_choice(asked: &Asked, turn: &KickoffTurn) -> Option<CoachChoice> {
    let Asked {
        board,
        w,
        candidates,
    } = asked;
    let available = available_actions(candidates);
    let has_actor = place_of_kind(candidates, CandidateKind::EndActivation).is_some();
    match kickoff_move(TurnArgs {
        board,
        w,
        turn,
        candidates,
        available: &available,
    }) {
        KickoffMove::Choice(choice) => return Some(choice),
        KickoffMove::Plan { plan, note } => {
            let index = if has_actor {
                next_step(candidates, &plan)
            } else {
                declaration_index(candidates, &plan)
            };
            if let Some(index) = index {
                return Some(CoachChoice {
                    note: Some(note),
                    ..at(index)
                });
            }
        }
        KickoffMove::Done => {}
    }
    let done = if has_actor {
        CandidateKind::EndActivation
    } else {
        CandidateKind::EndTurn
    };
    place_of_kind(candidates, done).map(at)
}
