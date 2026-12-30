use alloc::{boxed::Box, format, string::String, vec::Vec};

use crate::{
    commands::Command,
    events::Event,
    game::{Answers, Flow, FreshDice, Halt, Match, Voice},
    ids::TeamId,
    managers::ball_manager::{RehearsedKick, kick_to, resume_kick},
    progression::match_stats,
    service::{
        answers::answer_from,
        dispatch::dispatch,
        inducements::hold_free_inducements,
        match_flow::begin,
        opening::{adopt, open},
    },
    state::{
        inducements::Held,
        questions::{Answer, Pending},
        words::{KickStage, Phase},
    },
};

#[derive(Clone)]
enum Step {
    Open,
    Adopt(Option<Box<Pending>>),
    Begin,
    HoldInducements(Vec<Held>),
    Rehearse(RehearsedKick),
    ApplySpp(Option<TeamId>),
    Command(Command),
}

impl Step {
    fn take(&self, game: &mut Match) -> Flow {
        match self {
            Self::Open => open(game),
            Self::Adopt(pending) => adopt(game, pending.as_deref().cloned()),
            Self::Begin => begin(game),
            Self::HoldInducements(inventory) => hold_free_inducements(game, inventory.clone()),
            Self::Rehearse(kick) => kick_to(game, kick.clone()),
            Self::ApplySpp(conceding) => match_stats::apply_spp(game, *conceding),
            Self::Command(command) => dispatch(game, command),
        }
    }
}

#[derive(Clone)]
struct Suspended {
    start: Box<Match>,
    step: Step,
    answers: Vec<Answer>,
    fresh_dice: Vec<FreshDice>,
}

#[derive(Clone)]
pub struct Engine {
    pub game: Match,
    suspended: Option<Suspended>,
}

#[derive(Clone, Debug, Default, PartialEq)]
pub struct Reply {
    pub refusal: Option<String>,
    pub events: Vec<Event>,
}

const fn asks_first(pending: &Pending) -> bool {
    match pending {
        Pending::KickoffEvent(_)
        | Pending::BlockDice(_)
        | Pending::PushDirection(_)
        | Pending::FollowUp(_)
        | Pending::Touchback(_) => false,
        Pending::Reroll(_)
        | Pending::Reaction(_)
        | Pending::Bite(_)
        | Pending::Interception(_)
        | Pending::Apothecary(_)
        | Pending::Inducement(_)
        | Pending::FoulAssists(_)
        | Pending::ReserveMove(_)
        | Pending::CrossAssist(_) => true,
    }
}

fn gate(pending: Option<&Pending>, command: &Command) -> Option<String> {
    let reply_for = command.replies_to();
    let Some(pending) = pending else {
        return reply_for.map(|_| "no-decision-pending".into());
    };
    let word = pending.word();
    (reply_for != Some(word))
        .then(|| format!("decision-pending:{word} — resolve it before other commands"))
}

const fn is_query(command: &Command) -> bool {
    matches!(
        command,
        Command::State(_) | Command::LegalActions(_) | Command::OfferInducements(_)
    )
}

fn come_to_rest(game: &mut Match) -> Flow {
    game.settle()?;
    resume_kick(game)?;
    game.settle()
}

fn fault_of(flow: &Flow) -> Option<&String> {
    match flow {
        Err(Halt::Fault(reason)) => Some(reason),
        Err(Halt::Unanswered) | Ok(()) => None,
    }
}

fn refused(reason: String) -> Reply {
    Reply {
        refusal: Some(reason),
        events: Vec::new(),
    }
}

impl Engine {
    #[must_use]
    pub fn new(game: Match) -> Self {
        Self::after(game, Step::Open)
    }

    #[must_use]
    pub fn resynced(game: Match, pending: Option<Pending>) -> Self {
        Self::after(game, Step::Adopt(pending.map(Box::new)))
    }

    fn after(game: Match, step: Step) -> Self {
        let mut engine = Self {
            game,
            suspended: None,
        };
        engine.start(step);
        engine
    }

    pub fn begin_match(&mut self) -> Reply {
        self.start(Step::Begin)
    }

    pub fn hold_inducements(&mut self, inventory: Vec<Held>) -> Reply {
        self.start(Step::HoldInducements(inventory))
    }

    pub fn rehearse_kickoff_event(&mut self, kick: RehearsedKick) -> Reply {
        self.start(Step::Rehearse(kick))
    }

    pub fn apply_spp(&mut self, conceding_team: Option<TeamId>) -> Reply {
        self.start(Step::ApplySpp(conceding_team))
    }

    #[must_use]
    pub fn is_suspended(&self) -> bool {
        let is_asked = self.game.pending.as_ref().is_some_and(asks_first);
        let is_flying = self
            .game
            .kick
            .as_ref()
            .is_some_and(|kick| kick.stage != KickStage::Landed);
        self.suspended.is_some() || is_asked || is_flying
    }

    #[must_use]
    pub const fn is_at_rest(&self) -> bool {
        let is_restorable = matches!(
            self.game.pending,
            None | Some(Pending::KickoffEvent(_) | Pending::Touchback(_))
        );
        self.suspended.is_none() && is_restorable && !self.game.turns.turnover
    }

    fn start(&mut self, step: Step) -> Reply {
        let start = Box::new(self.game.clone());
        self.run(Suspended {
            start,
            step,
            answers: Vec::new(),
            fresh_dice: Vec::new(),
        })
    }

    #[must_use]
    pub fn began_in(&self) -> Phase {
        self.suspended
            .as_ref()
            .map_or(self.game.phase, |suspended| suspended.start.phase)
    }

    pub fn hush(&mut self) {
        self.game.voice = Voice::Silent;
        if let Some(suspended) = &mut self.suspended {
            suspended.start.voice = Voice::Silent;
        }
    }

    pub fn reseed(&mut self, seed: i64) {
        self.game.dice.reseed(seed);
        if let Some(suspended) = &mut self.suspended {
            let after_answer = suspended.answers.len();
            suspended
                .fresh_dice
                .retain(|fresh| fresh.after_answer != after_answer);
            suspended.fresh_dice.push(FreshDice { after_answer, seed });
        }
    }

    pub fn execute(&mut self, command: &Command) -> Reply {
        if is_query(command) {
            return Reply::default();
        }
        if let Some(reason) = gate(self.game.pending.as_ref(), command) {
            return refused(reason);
        }
        match (&self.game.pending, self.suspended.take()) {
            (Some(pending), Some(suspended)) if asks_first(pending) => {
                let pending = pending.clone();
                self.answer(&pending, suspended, command)
            }
            _ => self.start(Step::Command(command.clone())),
        }
    }

    fn answer(&mut self, pending: &Pending, mut suspended: Suspended, command: &Command) -> Reply {
        match answer_from(&self.game.format, pending, command) {
            Ok(answer) => {
                suspended.answers.push(answer);
                self.run(suspended)
            }
            Err(reason) => {
                self.suspended = Some(suspended);
                refused(format!("command-failed: {reason}"))
            }
        }
    }

    fn run(&mut self, asked: Suspended) -> Reply {
        let mut game = (*asked.start).clone();
        game.answers = Answers::new(asked.answers.iter().cloned(), &asked.fresh_dice);
        game.log.clear();
        game.resumed_at = 0;
        let outcome = asked.step.take(&mut game);
        let settled = if outcome == Err(Halt::Unanswered) {
            outcome.clone()
        } else {
            come_to_rest(&mut game)
        };
        let is_waiting = settled == Err(Halt::Unanswered);
        let reason = fault_of(&outcome)
            .or(fault_of(&settled))
            .filter(|_| asked.answers.is_empty());
        let refusal = reason.map(|reason| format!("command-failed: {reason}"));
        if !is_waiting && refusal.is_none() {
            game.pending = game.pending.take().or_else(|| game.held_follow_up.take());
        }
        let resumed_at = game.resumed_at.min(game.log.len());
        let events = game.log.split_off(resumed_at);
        game.log.clear();
        self.game = game;
        self.suspended = is_waiting.then_some(asked);
        Reply { refusal, events }
    }
}
