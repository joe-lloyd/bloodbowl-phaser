use crate::{
    events::{BlockRollData, Event, SelectPushDirection},
    game::Match,
    ids::PlayerId,
    square::Square,
    state::questions::{BlockDicePending, FollowUpPending, Pending, PushPending, TouchbackPending},
};

fn block_dice_decision(m: &Match, data: &BlockRollData) -> Option<Pending> {
    let chooser = m.find(if data.is_attacker_choice {
        data.attacker
    } else {
        data.defender
    })?;
    Some(Pending::BlockDice(BlockDicePending {
        attacker: data.attacker,
        defender: data.defender,
        chooser: chooser.team,
        options: data.results.clone(),
        stage: data.choice_stage,
        team_reroll: data.team_reroll_available,
        pro: data.pro_available,
        brawler: data.brawler_available,
        veteran: data.veteran_reroll_available,
    }))
}

fn push_decision(data: &SelectPushDirection) -> Pending {
    Pending::PushDirection(PushPending {
        attacker: data.attacker,
        defender: data.defender,
        result: data.result_type.clone().unwrap_or_else(|| "push".into()),
        after_push: data.after_push,
        chooser: data.chooser,
        options: data.valid_directions.clone(),
    })
}

const fn follow_up(attacker: PlayerId, target: Square) -> Pending {
    Pending::FollowUp(FollowUpPending { attacker, target })
}

fn engine_decision(m: &Match, event: &Event) -> Option<Pending> {
    if let Event::BlockDiceRolled(data) | Event::BlockDiceKept(data) = event {
        return block_dice_decision(m, data);
    }
    if let Event::SelectPushDirection(data) = event {
        return Some(push_decision(data));
    }
    if let Event::PlayerMoved(moved) = event {
        return moved
            .follow_up
            .as_ref()
            .map(|data| follow_up(data.attacker, data.target));
    }
    if let Event::TouchbackAwarded(awarded) = event {
        return Some(Pending::Touchback(TouchbackPending { team: awarded.team }));
    }
    if let Event::FollowUpPrompt(prompt) = event {
        return (prompt.repeat != Some(true)).then(|| follow_up(prompt.attacker, prompt.target));
    }
    None
}

pub(super) fn surface_decision(m: &mut Match, event: &Event) {
    if let Some(pending) = engine_decision(m, event) {
        m.pending = Some(pending);
    }
}
