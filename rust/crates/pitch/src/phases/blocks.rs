use alloc::{format, rc::Rc, vec::Vec};
use core::cell::RefCell;

use domain::{
    commands::{Block, Command},
    events::{
        ConfirmationResult, Event, PromptRoll, PromptRollType, RequestConfirmation, RollBlockDice,
        StepPrompt,
    },
    game::Match,
    ids::PlayerId,
    kickoff::drive_effects::{effective_ma, with_drive_modifiers},
    rolls::required_roll,
    rules::roll_preview::rush_roll_modifier,
    skills::movement::move_allowance,
    state::{player::Player, words::Action},
};

use crate::show::{Show, on};

const RUSH_CONFIRM: &str = "blitz-rush-confirm";
const NO_MOVEMENT: &str = "No movement left to make the Blitz block!";

pub(super) struct BlockReplies {
    show: Show,
    pending: RefCell<Option<RollBlockDice>>,
}

fn blitzer(game: &Match, attacker: PlayerId) -> Option<&Player> {
    let active = game.active.as_ref()?;
    let is_blitz = active.player == attacker && active.action == Some(Action::Blitz);
    game.find(attacker).filter(|_| is_blitz)
}

fn rush_question(game: &Match, attacker: &Player) -> RequestConfirmation {
    let target = required_roll(
        game.format.rules.rush_target,
        rush_roll_modifier(game, attacker),
    );
    RequestConfirmation {
        action_id: RUSH_CONFIRM.into(),
        title: "Rush Required!".into(),
        message: format!(
            "This block needs a Rush: {target}+.\nA fail knocks the blitzer down. It is a turnover and no block is rolled."
        ),
        confirm_label: Some("Rush!".into()),
        cancel_label: Some("Cancel".into()),
        alternative_label: None,
        risky: Some(true),
        chooser: Some(attacker.team),
        step: Some(StepPrompt {
            player: attacker.id,
            rolls: Vec::from([PromptRoll {
                kind: PromptRollType::Rush,
                target,
            }]),
        }),
    }
}

impl BlockReplies {
    pub(super) fn install(show: &Show) {
        let replies = Rc::new(Self {
            show: show.clone(),
            pending: RefCell::default(),
        });
        let this = Rc::clone(&replies);
        on!(show, Handlers, Event::RollBlockDice(asked) => this.roll(asked));
        on!(show, Handlers, Event::ConfirmationResult(answer) => replies.confirmed(answer));
    }

    fn block(&self, asked: &RollBlockDice) {
        self.show.command(&Command::Block(Block {
            attacker: asked.attacker,
            defender: asked.defender,
        }));
    }

    fn roll(&self, asked: &RollBlockDice) {
        let game = self.show.live();
        let Some(attacker) = blitzer(&game, asked.attacker) else {
            return self.block(asked);
        };
        let next = game.turn.movement_used.count(attacker.id) + 1;
        if next > move_allowance(&with_drive_modifiers(&game, attacker)) {
            self.show.tell(&Event::Notification(NO_MOVEMENT.into()));
            return self.show.tell(&Event::BlockRollCancelled);
        }
        if next > effective_ma(&game, attacker) && asked.rush_accepted != Some(true) {
            self.pending.replace(Some(asked.clone()));
            let question = rush_question(&game, attacker);
            return self.show.tell(&Event::RequestConfirmation(question));
        }
        self.block(asked);
    }

    fn confirmed(&self, answer: &ConfirmationResult) {
        if answer.action_id != RUSH_CONFIRM {
            return;
        }
        match self.pending.take().filter(|_| answer.confirmed) {
            Some(asked) => self.block(&asked),
            None => self.show.tell(&Event::BlockRollCancelled),
        }
    }
}
