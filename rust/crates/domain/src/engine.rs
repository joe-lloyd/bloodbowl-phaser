use alloc::{boxed::Box, format, string::String, vec::Vec};

use crate::{
    commands::Command,
    events::Event,
    game::{Answers, Flow, Halt, Match},
    managers::ball_manager::resume_kick,
    service::{answers::answer_from, dispatch::dispatch, opening::open},
    state::questions::{Answer, Pending},
};

#[derive(Clone)]
enum Step {
    Open,
    Command(Command),
}

impl Step {
    fn take(&self, game: &mut Match) -> Flow {
        match self {
            Self::Open => open(game),
            Self::Command(command) => dispatch(game, command),
        }
    }
}

#[derive(Clone)]
struct Suspended {
    start: Box<Match>,
    step: Step,
    answers: Vec<Answer>,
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
    (reply_for != Some(word)).then(|| format!("decision-pending:{word} — resolve it before other commands"))
}

const fn is_query(command: &Command) -> bool {
    matches!(command, Command::State(_) | Command::LegalActions(_) | Command::OfferInducements(_))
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
    Reply { refusal: Some(reason), events: Vec::new() }
}

impl Engine {
    #[must_use]
    pub fn new(game: Match) -> Self {
        let start = Box::new(game.clone());
        let mut engine = Self { game, suspended: None };
        engine.run(Suspended { start, step: Step::Open, answers: Vec::new() });
        engine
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
            _ => {
                let start = Box::new(self.game.clone());
                self.run(Suspended { start, step: Step::Command(command.clone()), answers: Vec::new() })
            }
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
        game.answers = Answers::new(asked.answers.iter().cloned());
        game.log.clear();
        game.resumed_at = 0;
        let outcome = asked.step.take(&mut game);
        let settled = if outcome == Err(Halt::Unanswered) { outcome.clone() } else { come_to_rest(&mut game) };
        let is_waiting = settled == Err(Halt::Unanswered);
        let reason = fault_of(&outcome).or(fault_of(&settled)).filter(|_| asked.answers.is_empty());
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
