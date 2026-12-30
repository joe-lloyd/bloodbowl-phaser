use alloc::{boxed::Box, format, rc::Rc, string::String, vec::Vec};

use crate::{
    commands::Command,
    events::Event,
    game::{Answers, Flow, FreshDice, Halt, Match, Replies, Voice},
    ids::TeamId,
    managers::ball_manager::{RehearsedKick, kick_to, resume_kick},
    progression::match_stats,
    reel::Shot,
    service::{
        answers::answer_from,
        dispatch::dispatch,
        inducements::hold_free_inducements,
        match_flow::begin,
        match_start::toss_coin,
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
    TossCoin,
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
            Self::TossCoin => toss_coin(game),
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

struct Played {
    is_waiting: bool,
    refusal: Option<String>,
}

fn settled(game: &mut Match, outcome: &Flow) -> Played {
    let rest = if *outcome == Err(Halt::Unanswered) {
        Err(Halt::Unanswered)
    } else {
        come_to_rest(game)
    };
    let is_waiting = rest == Err(Halt::Unanswered);
    let reason = fault_of(outcome)
        .or(fault_of(&rest))
        .filter(|_| game.answers.are_untouched());
    let refusal = reason.map(|reason| format!("command-failed: {reason}"));
    if !is_waiting && refusal.is_none() {
        game.pending = game.pending.take().or_else(|| game.held_follow_up.take());
    }
    Played {
        is_waiting,
        refusal,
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

    pub fn toss_coin(&mut self) -> Option<TeamId> {
        let reply = self.start(Step::TossCoin);
        reply.events.iter().find_map(|event| {
            if let Event::DiceRoll(rolled) = event {
                rolled.team
            } else {
                None
            }
        })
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

    pub fn take_shots(&mut self) -> Vec<Shot<Match>> {
        self.game.reel.take()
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
    pub fn did_begin_in_play(&self) -> bool {
        let began_in = self
            .suspended
            .as_ref()
            .map_or(self.game.phase, |suspended| suspended.start.phase);
        began_in == Phase::Play && !matches!(self.game.pending, Some(Pending::Touchback(_)))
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
                self.game.clone_from(&suspended.start);
                self.run(suspended)
            }
            Err(reason) => {
                self.suspended = Some(suspended);
                refused(format!("command-failed: {reason}"))
            }
        }
    }

    fn run(&mut self, asked: Suspended) -> Reply {
        self.game.freshen(Answers::new(
            asked.answers.iter().cloned(),
            &asked.fresh_dice,
        ));
        let outcome = asked.step.take(&mut self.game);
        let Played {
            is_waiting,
            refusal,
        } = settled(&mut self.game, &outcome);
        let game = &mut self.game;
        let resumed_at = game.resumed_at.min(game.log.len());
        let events = game.log.split_off(resumed_at);
        game.log.clear();
        self.suspended = is_waiting.then_some(asked);
        Reply { refusal, events }
    }

    fn rewound(&mut self, pending: &Pending, command: &Command) -> Result<Option<Step>, String> {
        let Some(suspended) = self.suspended.take().filter(|_| asks_first(pending)) else {
            return Ok(None);
        };
        let answer = answer_from(&self.game.format, pending, command)?;
        self.game = *suspended.start;
        let answers = suspended.answers.into_iter().chain([answer]);
        self.game
            .freshen(Answers::new(answers, &suspended.fresh_dice));
        Ok(Some(suspended.step))
    }

    pub fn play(&mut self, command: &Command, replies: &Rc<dyn Replies>) -> Option<String> {
        let refusal = gate(self.game.pending.as_ref(), command);
        if refusal.is_some() {
            return refusal;
        }
        let asked = match self.game.pending.clone() {
            Some(pending) => match self.rewound(&pending, command) {
                Ok(asked) => asked,
                Err(reason) => return Some(reason),
            },
            None => None,
        };
        if asked.is_none() {
            self.game.freshen(Answers::default());
        }
        self.game.answers.go_live(replies);
        let outcome = match &asked {
            Some(step) => step.take(&mut self.game),
            None => dispatch(&mut self.game, command),
        };
        settled(&mut self.game, &outcome).refusal
    }
}
