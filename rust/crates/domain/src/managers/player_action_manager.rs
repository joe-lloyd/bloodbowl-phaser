use alloc::{format, vec::Vec};

use crate::{
    events::{Event, TurnDataUpdated},
    game::{Flow, Match},
    ids::{PlayerId, TeamId},
    inducements::match_inducements::{foul_spent, spend_measure},
    rules::{
        action_availability::team_mate_throw_spent,
        awaiting_declaration::must_redeclare,
        balls::ball_of,
        turn_spend::{
            BallMovedArgs, Counted, Declaration, ball_moved, may_spend, spend, target_of,
        },
    },
    skill::Skill,
    state::{
        inducements::Measure,
        turn::{Active, Razzle},
        words::{Action, BlockReplacement, TeamMateMode},
    },
};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum CommitReason {
    Movement,
    BlockReplacement,
    Activated,
    Gate,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct DeclarationChoices {
    pub block_replacement: Option<BlockReplacement>,
    pub against: Option<TeamId>,
    pub team_mate_mode: Option<TeamMateMode>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Declaring {
    pub player: PlayerId,
    pub action: Action,
    pub choices: DeclarationChoices,
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum ThrowLimit {
    Thrown,
    Kicked,
}

#[must_use]
pub fn open_activation(active: &Active) -> Active {
    Active {
        squig_rage_settled: Some(true),
        stalling: active.stalling,
        ..Active::new(active.player, None)
    }
}

pub fn declare_action(m: &mut Match, declaring: Declaring) -> Flow<bool> {
    if !can_declare_action(m, declaring) {
        return Ok(false);
    }
    let Declaring {
        player,
        action,
        choices,
    } = declaring;
    let is_grudge = matches!(
        declaration_of(m, declaring),
        Some(foul @ Declaration::Foul(_)) if !may_spend(&m.format, &m.turn.spend, foul)
    );
    m.active = Some(Active {
        grudge_match: is_grudge.then_some(true),
        block_replacement: choices.block_replacement,
        block_replacement_used: choices.block_replacement.map(|_| false),
        against: choices.against,
        team_mate_mode: choices.team_mate_mode,
        ..Active::new(player, Some(action))
    });
    m.emit(Event::Notification(format!(
        "Action Declared: {}",
        action.word().to_uppercase()
    )))?;
    Ok(true)
}

#[must_use]
pub fn is_action_committed(m: &Match, player: PlayerId) -> Option<CommitReason> {
    let active = m.active_as(player)?;
    if has_moved_since_declaration(m, active) {
        return Some(CommitReason::Movement);
    }
    if active.block_replacement_used == Some(true) {
        return Some(CommitReason::BlockReplacement);
    }
    if m.turn.activated.contains(&player) {
        return Some(CommitReason::Activated);
    }
    let has_rolled = active.committed == Some(true) || active.activation_roll_started == Some(true);
    has_rolled.then_some(CommitReason::Gate)
}

fn has_moved_since_declaration(m: &Match, active: &Active) -> bool {
    let before = active
        .razzle
        .as_ref()
        .and_then(|razzle| razzle.movement_before)
        .unwrap_or(0);
    m.turn.movement_used.count(active.player) > before
}

#[must_use]
pub const fn describe_commit_reason(reason: CommitReason) -> &'static str {
    match reason {
        CommitReason::Movement => "movement already used",
        CommitReason::BlockReplacement => "attack already spent",
        CommitReason::Activated => "already activated",
        CommitReason::Gate => "dice already rolled",
    }
}

pub fn commit_action(m: &mut Match, player: PlayerId) -> Flow {
    let Some(active) = m
        .active
        .as_mut()
        .filter(|active| active.player == player && active.committed != Some(true))
    else {
        return Ok(());
    };
    active.committed = Some(true);
    let active = active.clone();
    if active
        .razzle
        .as_ref()
        .is_some_and(|razzle| razzle.actions.len() == 1)
    {
        spend_measure(m, m.player(player)?.team, Measure::RazzleDazzle)?;
    }
    update_turn_flags(m, &active)
}

fn can_cancel(m: &Match, active: &Active) -> bool {
    let is_waiting = active
        .razzle
        .as_ref()
        .is_some_and(|razzle| razzle.awaiting_second == Some(true));
    !is_waiting
        && !must_redeclare(m, active.player)
        && is_action_committed(m, active.player).is_none()
}

fn after_cancel(active: &Active) -> Option<Active> {
    if active.squig_rage_settled == Some(true) {
        return Some(open_activation(active));
    }
    let [first, _] = active.razzle.as_ref()?.actions.as_slice() else {
        return None;
    };
    Some(Active {
        bloodlust_unsated: active.bloodlust_unsated.filter(|is_unsated| *is_unsated),
        committed: Some(true),
        razzle: Some(Razzle {
            actions: Vec::from([*first]),
            awaiting_second: Some(true),
            movement_before: None,
        }),
        ..Active::new(active.player, Some(*first))
    })
}

pub fn cancel_action(m: &mut Match, player: PlayerId) -> Flow<bool> {
    let Some(active) = m
        .active
        .as_ref()
        .filter(|active| active.player == player && can_cancel(m, active))
    else {
        return Ok(false);
    };
    m.active = after_cancel(active);
    Ok(true)
}

#[must_use]
pub fn can_declare_action(m: &Match, declaring: Declaring) -> bool {
    let Declaring {
        player,
        action,
        choices,
    } = declaring;
    if holds_moved_ball(m, player, action) {
        return false;
    }
    if let Some(declaration) = declaration_of(m, declaring) {
        return may_declare(m, player, declaration);
    }
    if action == Action::ThrowTeamMate {
        return team_mate_throw_limit(m, player, choices.team_mate_mode).is_some();
    }
    let needs_target = matches!(action, Action::Blitz | Action::Foul);
    let is_bomb_spent = action == Action::ThrowBomb && m.turn.has_thrown_bomb;
    let is_secure_spent = action == Action::SecureBall && m.turn.has_secured_ball;
    !needs_target && !is_bomb_spent && !is_secure_spent
}

fn team_mate_throw_limit(
    m: &Match,
    player: PlayerId,
    mode: Option<TeamMateMode>,
) -> Option<ThrowLimit> {
    let player = m.find(player)?;
    let may_throw = mode != Some(TeamMateMode::Kick)
        && player.has(Skill::ThrowTeamMate)
        && !team_mate_throw_spent(&m.format, &m.turn);
    if may_throw {
        return Some(ThrowLimit::Thrown);
    }
    let may_kick = mode != Some(TeamMateMode::Throw)
        && player.has(Skill::KickTeamMate)
        && !m.turn.has_kicked_team_mate;
    may_kick.then_some(ThrowLimit::Kicked)
}

fn throw_uses_pass(m: &Match, player: PlayerId, mode: Option<TeamMateMode>) -> bool {
    m.format.rules.format.does_team_mate_throw_use_pass
        && team_mate_throw_limit(m, player, mode) == Some(ThrowLimit::Thrown)
}

fn holds_moved_ball(m: &Match, player: PlayerId, action: Action) -> bool {
    let kind = if action == Action::Handoff {
        Counted::Handoff
    } else {
        Counted::Pass
    };
    if !matches!(action, Action::Pass | Action::Handoff) {
        return false;
    }
    let ball = m.find(player).and_then(|player| ball_of(m, player));
    ball.is_some_and(|ball| {
        ball_moved(
            &m.format,
            BallMovedArgs {
                ledger: &m.turn.spend,
                kind,
                ball,
            },
        )
    })
}

fn may_declare(m: &Match, player: PlayerId, declaration: Declaration) -> bool {
    match declaration {
        Declaration::Foul(against) => m
            .find(player)
            .is_some_and(|fouler| !foul_spent(m, fouler.team, against)),
        Declaration::Blitz(_) | Declaration::Pass | Declaration::Handoff => {
            may_spend(&m.format, &m.turn.spend, declaration)
        }
    }
}

fn declaration_of(m: &Match, declaring: Declaring) -> Option<Declaration> {
    let Declaring {
        player,
        action,
        choices,
    } = declaring;
    let is_pass = action == Action::Pass
        || (action == Action::ThrowTeamMate && throw_uses_pass(m, player, choices.team_mate_mode));
    if is_pass {
        return Some(Declaration::Pass);
    }
    if action == Action::Handoff {
        return Some(Declaration::Handoff);
    }
    if !matches!(action, Action::Blitz | Action::Foul) {
        return None;
    }
    let target = target_of(m, m.find(player)?.team, choices.against)?;
    Some(if action == Action::Blitz {
        Declaration::Blitz(target)
    } else {
        Declaration::Foul(target)
    })
}

fn update_turn_flags(m: &mut Match, active: &Active) -> Flow {
    if let Some(action) = active.action {
        let choices = DeclarationChoices {
            block_replacement: active.block_replacement,
            against: active.against,
            team_mate_mode: active.team_mate_mode,
        };
        spend_on(
            m,
            Declaring {
                player: active.player,
                action,
                choices,
            },
        );
    }
    m.emit(Event::TurnDataUpdated(TurnDataUpdated {
        spend: m.turn.spend.clone(),
    }))
}

fn spend_on(m: &mut Match, declaring: Declaring) {
    if let Some(declaration) = declaration_of(m, declaring) {
        m.turn.spend = spend(&m.turn.spend, declaration);
        return;
    }
    if declaring.action == Action::ThrowTeamMate {
        match team_mate_throw_limit(m, declaring.player, declaring.choices.team_mate_mode) {
            Some(ThrowLimit::Thrown) => m.turn.has_thrown_team_mate = true,
            Some(ThrowLimit::Kicked) => m.turn.has_kicked_team_mate = true,
            None => {}
        }
    }
    m.turn.has_thrown_bomb = m.turn.has_thrown_bomb || declaring.action == Action::ThrowBomb;
    m.turn.has_secured_ball = m.turn.has_secured_ball || declaring.action == Action::SecureBall;
}
