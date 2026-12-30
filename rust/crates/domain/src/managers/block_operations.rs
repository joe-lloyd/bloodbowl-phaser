use crate::{
    events::{Event, FollowUpPrompt},
    game::{Flow, Match, Task},
    ids::PlayerId,
    managers::block_manager_base::is_ball_and_chain,
    operations::ball_and_chain_operation::move_ball_and_chain,
    rules::player_location::{SewerFall, drop_into_sewer_pit},
    square::Square,
};

pub(crate) struct FollowUp {
    pub(crate) attacker: PlayerId,
    pub(crate) target: Square,
}

pub(crate) fn crowd_surf_follow_up(m: &mut Match, op: &FollowUp) -> Flow {
    let FollowUp { attacker, target } = *op;
    m.emit(Event::FollowUpPrompt(FollowUpPrompt {
        attacker,
        target,
        repeat: None,
    }))
}

pub(crate) fn fall_into_pit(m: &mut Match, player: PlayerId, fall: SewerFall) -> Flow {
    if m.player(player)?.at.is_none() {
        return Ok(());
    }
    drop_into_sewer_pit(m, player, fall)
}

pub(crate) fn forced_follow_up(m: &mut Match, op: &FollowUp, settle: Task) -> Flow {
    let FollowUp { attacker, target } = *op;
    if is_ball_and_chain(m, attacker) {
        move_ball_and_chain(m, attacker, target)?;
    } else {
        m.follow_up_push(attacker, target)?;
    }
    settle(m)
}

pub(crate) fn finish_block(m: &mut Match, attacker: PlayerId) -> Flow {
    m.add(move |m| m.finish_block_activation(attacker))
}
