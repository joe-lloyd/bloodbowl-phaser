use alloc::format;

use crate::{
    commands::{DeclareAction, MoveStep},
    events::{Event, SkillTriggered},
    game::{Flow, Match, fault},
    ids::PlayerId,
    kickoff::{kick_record::kickoff_turn_of, kickoff_turn::kickoff_turn_allows},
    managers::movement_manager,
    rules::{
        action_availability::uses_base_move,
        awaiting_declaration::must_redeclare,
        balls::resting_ball,
        fumblerooski::{ball_drop_squares, may_leave_ball},
    },
    service::{
        activation::{activation_over, can_activate, cannot_act_now},
        declare_action::declare_action,
    },
    skill::Skill,
    square::Square,
    state::words::Action,
};

fn declared_action(m: &Match, player: PlayerId) -> Action {
    let active = m.active_as(player);
    active
        .and_then(|active| active.action)
        .unwrap_or(Action::Move)
}

fn refuse_outside_kickoff_turn(m: &Match, player: PlayerId, action: Action) -> Flow {
    if kickoff_turn_of(m).is_some() && (!can_activate(m, player) || !kickoff_turn_allows(m, action))
    {
        return fault("player-not-in-kickoff-turn");
    }
    Ok(())
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum BaseMove {
    Move,
    Stand,
}

fn may_use_base_move(m: &Match, player: PlayerId, kind: BaseMove) -> Flow<bool> {
    if activation_over(m, player) {
        return fault("This player cannot be activated");
    }
    if cannot_act_now(m, player) {
        return Ok(false);
    }
    let action = declared_action(m, player);
    refuse_outside_kickoff_turn(m, player, action)?;
    let stands_to_block = kind == BaseMove::Stand
        && action == Action::Block
        && m.find(player)
            .is_some_and(|player| player.has(Skill::JumpUp));
    if !uses_base_move(action) && !stands_to_block {
        return fault(format!("A player may not move during a {action} action"));
    }
    Ok(true)
}

pub fn move_player(m: &mut Match, player: PlayerId, path: &[MoveStep]) -> Flow {
    if !may_use_base_move(m, player, BaseMove::Move)? {
        return Ok(());
    }
    movement_manager::move_player(m, player, path)?;
    m.commit_action(player)
}

fn may_drop_on(m: &Match, player: PlayerId, square: Square) -> Option<Square> {
    let holder = m.find(player).filter(|_| !cannot_act_now(m, player))?;
    let from = holder.at.filter(|_| may_leave_ball(m, holder))?;
    let legal = ball_drop_squares(m, from, |square| m.player_at(square).is_some());
    legal.contains(&square).then_some(from)
}

pub fn drop_ball_with_fumblerooski(m: &mut Match, player: PlayerId, square: Square) -> Flow<bool> {
    let Some(from) = may_drop_on(m, player, square) else {
        return Ok(false);
    };
    let ball = resting_ball(m, from);
    m.place_ball(ball, square)?;
    if m.balls.len() > 1
        && let Some(active) = &mut m.active
    {
        active.dropped_ball = Some(ball);
    }
    let effect = "Fumblerooski: left the ball behind without causing a Turnover";
    m.emit(Event::SkillTriggered(SkillTriggered::of(
        player,
        Skill::Fumblerooski,
        effect,
    )))?;
    Ok(true)
}

fn declare_move(m: &mut Match, player: PlayerId) -> Flow {
    let command = DeclareAction {
        player,
        action: Action::Move,
        block_replacement: None,
        razzle_dazzle: None,
        against: None,
        team_mate_mode: None,
    };
    if declare_action(m, &command)? {
        Ok(())
    } else {
        fault("This player cannot be activated")
    }
}

fn declare_move_to_stand(m: &mut Match, player: PlayerId) -> Flow<bool> {
    if must_redeclare(m, player) {
        declare_move(m, player)?;
        return Ok(true);
    }
    if !may_use_base_move(m, player, BaseMove::Stand)? {
        return Ok(false);
    }
    if m.active
        .as_ref()
        .is_none_or(|active| active.player != player)
    {
        declare_move(m, player)?;
    }
    Ok(true)
}

fn may_stand(m: &Match, player: PlayerId) -> bool {
    let active = m.active_as(player);
    active.is_some_and(|active| active.forced_block != Some(true))
        && !must_redeclare(m, player)
        && !m.turns.turnover
}

pub fn stand_up(m: &mut Match, player: PlayerId) -> Flow {
    if !declare_move_to_stand(m, player)? || !may_stand(m, player) {
        return Ok(());
    }
    movement_manager::stand_up(m, player)?;
    m.commit_action(player)
}

pub fn jump_player(m: &mut Match, player: PlayerId, target: Square) -> Flow {
    if !may_use_base_move(m, player, BaseMove::Move)? {
        return Ok(());
    }
    movement_manager::jump_player(m, player, target)?;
    m.commit_action(player)
}
