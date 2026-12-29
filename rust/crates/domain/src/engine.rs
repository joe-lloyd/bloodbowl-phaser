use alloc::{boxed::Box, format, string::String, vec::Vec};

use crate::{
    commands::Command,
    events::Event,
    game::{Answers, Halt, Match},
    managers::ball_manager::resume_kick,
    service::{answers::answer_from, dispatch::dispatch, opening},
    state::questions::{Answer, Pending},
};

#[derive(Clone)]
struct Suspended {
    start: Box<Match>,
    command: Command,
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

fn refused(reason: String) -> Reply {
    Reply { refusal: Some(reason), events: Vec::new() }
}

impl Engine {
    #[must_use]
    pub fn new(mut game: Match) -> Self {
        opening::open(&mut game);
        game.log.clear();
        Self { game, suspended: None }
    }

    pub fn execute(&mut self, command: &Command) -> Reply {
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
                self.run(Suspended { start, command: command.clone(), answers: Vec::new() })
            }
        }
    }

    fn answer(&mut self, pending: &Pending, mut suspended: Suspended, command: &Command) -> Reply {
        match answer_from(pending, command) {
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
        let outcome = dispatch(&mut game, &asked.command);
        let settled = match &outcome {
            Err(Halt::Unanswered) => Err(Halt::Unanswered),
            Err(Halt::Fault(_)) | Ok(()) => game.settle().and_then(|()| resume_kick(&mut game)),
        };
        let is_waiting = settled == Err(Halt::Unanswered);
        let refusal = match outcome {
            Err(Halt::Fault(reason)) => Some(format!("command-failed: {reason}")),
            Err(Halt::Unanswered) | Ok(()) => None,
        };
        if !is_waiting && refusal.is_none() && game.pending.is_none() {
            game.pending = game.held_follow_up.take();
        }
        let resumed_at = game.resumed_at.min(game.log.len());
        let events = game.log.split_off(resumed_at);
        game.log.clear();
        self.game = game;
        self.suspended = is_waiting.then_some(asked);
        Reply { refusal, events }
    }
}
