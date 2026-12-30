use domain::{
    commands::{
        ChooseBlockResult, ChooseFollowUp, ChooseInterception, Command, KeepBlockDice,
        ProRerollBlock, UseApothecary, UseReaction, UseReroll,
    },
    events::Event,
};

use crate::show::{Show, on};

macro_rules! reply {
    ($show:ident, $pattern:pat => $command:expr) => {
        let desk = $show.clone();
        on!($show, Handlers, $pattern => {
            desk.command(&$command);
        });
    };
}

pub(super) fn listen_to_replies(show: &Show) {
    listen_to_block_dice(show);
    reply!(show, Event::RerollResponse(reply) => Command::UseReroll(UseReroll {
        accept: reply.accept,
        source: reply.source,
    }));
    reply!(show, Event::ReactionResponse(reply) => Command::UseReaction(UseReaction {
        accept: reply.accept,
    }));
    reply!(show, Event::InterceptionResponse(reply) => {
        Command::ChooseInterception(ChooseInterception { player: reply.player })
    });
    reply!(show, Event::ApothecaryResponse(reply) => Command::UseApothecary(UseApothecary {
        accept: reply.accept,
    }));
    reply!(show, Event::FollowUpResponse(reply) => Command::ChooseFollowUp(ChooseFollowUp {
        follow_up: reply.follow_up && reply.target.is_some(),
    }));
}

fn listen_to_block_dice(show: &Show) {
    reply!(show, Event::BlockResultSelected(chosen) => {
        Command::ChooseBlockResult(ChooseBlockResult { index: chosen.index })
    });
    reply!(show, Event::KeepBlockDice(kept) => Command::KeepBlockDice(KeepBlockDice {
        attacker: kept.attacker,
    }));
    reply!(show, Event::TeamRerollBlock(asked) => {
        Command::TeamRerollBlock(domain::commands::TeamRerollBlock { attacker: asked.attacker })
    });
    reply!(show, Event::ProRerollBlockDie(asked) => Command::ProRerollBlock(ProRerollBlock {
        attacker: asked.attacker,
        die_index: asked.die_index,
    }));
    reply!(show, Event::BrawlerRerollBlockDie(asked) => {
        Command::BrawlerRerollBlock(domain::commands::BrawlerRerollBlock { attacker: asked.attacker })
    });
    reply!(show, Event::VeteranRerollBlock(asked) => {
        Command::VeteranRerollBlock(domain::commands::VeteranRerollBlock { attacker: asked.attacker })
    });
}
