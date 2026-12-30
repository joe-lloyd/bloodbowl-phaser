use domain::{
    commands::Command,
    rules::bloodlust::is_thrall_lineman,
    skill::Skill,
    state::{inducements::Measure, questions::ReactionQuestion, words::Action},
};

use crate::{
    activation_context::Context,
    activations::{
        Activation, BlitzBlock, ContinuationPlansArgs, Intent, continuation_plans, plan_identity,
    },
    board::{Board, FieldPlayer, carried_by},
    decision_picks::first,
    feeding::has_bite_support,
    measure_choices::one_off_reaction,
    pricing::Asked,
    reaction_choices::reaction_answer,
    wrestle::{defender_wrestles, takes_wrestle},
};

const CHANGES_ACTION: &str = "change the declared action";

fn answers(accept: bool) -> impl Fn(&Command) -> bool {
    move |command| matches!(command, Command::UseReaction(answer) if answer.accept == accept)
}

fn priced_with_set_piece(
    c: &Context,
    pending: &ReactionQuestion,
    planned: Option<&Activation>,
) -> bool {
    let Some(thrower) = c
        .board
        .ours()
        .iter()
        .find(|player| player.id == pending.player)
    else {
        return false;
    };
    let plans = continuation_plans(&ContinuationPlansArgs {
        board: c.board.clone(),
        w: c.w.clone(),
        player: thrower.clone(),
        action: Action::Pass,
        blitz_block: BlitzBlock::Ahead,
        available: c.available.clone(),
        skill_plans: c.skill_plans,
        turn_left: None,
    });
    let passes = || {
        plans
            .iter()
            .filter(|plan| matches!(plan.intent, Intent::Pass { .. }))
    };
    let planned = planned.map(plan_identity);
    let thrown = passes()
        .find(|plan| Some(plan_identity(plan)) == planned)
        .or_else(|| passes().next());
    thrown.is_some_and(|plan| {
        matches!(
            plan.intent,
            Intent::Pass {
                set_piece: true,
                ..
            }
        )
    })
}

fn keeps_fed_action(board: &Board, player: &FieldPlayer) -> bool {
    let action = board.game.active.as_ref().and_then(|active| active.action);
    matches!(action, Some(Action::Gaze | Action::Block))
        && has_bite_support(board, player, player.at)
}

fn spares_carrier(board: &Board, player: &FieldPlayer) -> bool {
    let mut thralls = board
        .ours()
        .iter()
        .filter(|mate| is_thrall_lineman(mate) && mate.at.is_beside(player.at));
    let only = thralls.next().filter(|_| thralls.next().is_none());
    only.is_some_and(|only| carried_by(board, only.id).is_some())
}

fn bloodlust_choice(asked: Asked, pending: &ReactionQuestion) -> Option<usize> {
    let board = asked.board;
    let player = board
        .ours()
        .iter()
        .find(|player| player.id == pending.player)?;
    let does_decline = if pending.prompt.contains(CHANGES_ACTION) {
        keeps_fed_action(board, player)
    } else {
        spares_carrier(board, player)
    };
    if does_decline {
        first(asked.candidates, answers(false))
    } else {
        None
    }
}

fn wrestle_choice(asked: Asked, pending: &ReactionQuestion) -> Option<usize> {
    let board = asked.board;
    let attacker = board.find(board.game.active.as_ref()?.player)?;
    let own = board.find(pending.player)?;
    let accept = if own.id == attacker.id {
        let defender = pending.opponent.and_then(|opponent| board.find(opponent));
        defender.is_some_and(|defender| takes_wrestle(board, own, defender))
    } else {
        defender_wrestles(attacker, own)
    };
    first(asked.candidates, answers(accept))
}

#[must_use]
pub fn skill_reaction_choice(
    asked: Asked,
    pending: &ReactionQuestion,
    planned: Option<&Activation>,
) -> Option<usize> {
    if pending.skill == Skill::Wrestle.word() {
        return wrestle_choice(asked, pending);
    }
    let price = asked.price?;
    if pending.skill == Skill::Bloodlust.word() {
        return bloodlust_choice(asked, pending);
    }
    let c = price.price();
    let accept = if pending.skill == Measure::SetPiece.word() {
        Some(priced_with_set_piece(c, pending, planned))
    } else {
        reaction_answer(c, pending).or_else(|| one_off_reaction(c, pending, planned))
    };
    first(asked.candidates, answers(accept?))
}
