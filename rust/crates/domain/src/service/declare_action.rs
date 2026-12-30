use alloc::{format, vec::Vec};

use crate::{
    commands::DeclareAction,
    events::Event,
    game::{Flow, Match, fault},
    ids::{PlayerId, TeamId},
    inducements::match_inducements::holds_measure,
    kickoff::{kick_record::kickoff_turn_of, kickoff_turn::kickoff_turn_allows},
    managers::{
        movement_manager::squares_in_reach,
        player_action_manager::{
            self, CommitReason, DeclarationChoices, Declaring, can_declare_action, cancel_action,
            describe_commit_reason, is_action_committed,
        },
    },
    operations::activation_gate_operation::{ActivationGates, activation_gate},
    rules::{
        action_availability::{can_blitz_to, razzle_dazzle_allows},
        awaiting_declaration::{must_redeclare, rage_leaves_open},
        balls::ball_on_square,
        block_replacements::{
            HasReachableBlockReplacementTargetArgs, block_replacement_label,
            block_replacement_skill, has_reachable_block_replacement_target,
            legal_block_replacement_targets,
        },
        secure_ball::can_secure_ball,
        square_set::SquareSet,
    },
    service::activation::{can_activate, could_score_without_dice},
    skill::Skill,
    skills::{
        contexts::ActionDeclaredContext,
        folds::{does_roll_to_act, fold_action_declared},
    },
    state::{
        inducements::Measure,
        player::Player,
        turn::{Active, Razzle},
        words::{Action, BlockReplacement, ConditionKind, Status},
    },
    validators::jump_reach::Ground,
};

const STANDING_ACTION_SKILLS: [(Action, Skill); 7] = [
    (Action::Stab, Skill::Stab),
    (Action::ThrowBomb, Skill::Bombardier),
    (Action::BallAndChain, Skill::BallAndChain),
    (Action::BreatheFire, Skill::BreatheFire),
    (Action::Vomit, Skill::ProjectileVomit),
    (Action::Chomp, Skill::MonstrousMouth),
    (Action::Chainsaw, Skill::Chainsaw),
];

const MOVE_FIRST_ACTION_SKILLS: [(Action, Skill); 2] = [
    (Action::Punt, Skill::Punt),
    (Action::Gaze, Skill::HypnoticGaze),
];

struct Declaration<'a> {
    command: &'a DeclareAction,
    team: TeamId,
    replacement: Option<BlockReplacement>,
    held: Option<Active>,
    first_action: Option<Action>,
}

fn block_replacement_for_direct_action(action: Action) -> Option<BlockReplacement> {
    BlockReplacement::from_word(action.word())
}

fn is_happy_to_wait(active: &Active) -> bool {
    active
        .razzle
        .as_ref()
        .is_some_and(|razzle| razzle.awaiting_second == Some(true))
}

fn second_action_after(held: Option<&Active>, player: PlayerId) -> Option<Action> {
    let held = held.filter(|held| held.player == player && is_happy_to_wait(held))?;
    held.razzle.as_ref()?.actions.first().copied()
}

pub fn declare_action(m: &mut Match, command: &DeclareAction) -> Flow<bool> {
    let DeclareAction { player, action, .. } = *command;
    if !can_activate(m, player) || !kickoff_turn_allows(m, action) {
        return Ok(false);
    }
    let held = m.active.clone();
    let declaration = Declaration {
        command,
        team: m.player(player)?.team,
        replacement: command
            .block_replacement
            .or_else(|| block_replacement_for_direct_action(action)),
        first_action: second_action_after(held.as_ref(), player),
        held,
    };
    let is_open = !razzle_dazzle_refuses(m, &declaration)?
        && (declaration.first_action.is_some() || may_redeclare(m, &declaration)?)
        && is_replacement_allowed(m, &declaration)?;
    if !is_open {
        return Ok(false);
    }
    expire_activation_conditions(m, player)?;
    if declaration_rules_refuse(m, player, action)? {
        return Ok(false);
    }
    record_declaration(m, &declaration)
}

fn finish_on_switch(m: &mut Match, declaration: &Declaration) -> Flow {
    let Some(held) = declaration
        .held
        .as_ref()
        .filter(|held| held.player != declaration.command.player)
    else {
        return Ok(());
    };
    if rage_leaves_open(Some(held)) || is_happy_to_wait(held) {
        cancel_action(m, held.player)?;
        m.finish_activation(held.player)?;
    }
    Ok(())
}

fn razzle_dazzle_refuses(m: &mut Match, declaration: &Declaration) -> Flow<bool> {
    let DeclareAction {
        player,
        action,
        razzle_dazzle,
        ..
    } = *declaration.command;
    if declaration
        .first_action
        .is_some_and(|first| !razzle_dazzle_allows(first, action))
    {
        let notice = "Razzle-Dazzle: the second Action cannot repeat the first, and only one of them may contain a Move.";
        m.emit(Event::Notification(notice.into()))?;
        return Ok(true);
    }
    let is_free_to_start = declaration.first_action.is_none()
        && kickoff_turn_of(m).is_none()
        && holds_measure(m, declaration.team, Measure::RazzleDazzle)
        && is_action_committed(m, player).is_none();
    Ok(razzle_dazzle == Some(true) && !is_free_to_start)
}

fn may_redeclare(m: &mut Match, declaration: &Declaration) -> Flow<bool> {
    let DeclareAction { player, action, .. } = *declaration.command;
    let direct = block_replacement_for_direct_action(action);
    if let Some(direct) = direct.filter(|_| m.turn.movement_used.count(player) > 0) {
        let (name, label) = (m.player(player)?.name(), block_replacement_label(direct));
        let notice = format!(
            "{name} has already moved — {label} must be declared as Blitz (with {label}) before moving."
        );
        m.emit(Event::Notification(notice))?;
        return Ok(false);
    }
    let Some(live) = declaration
        .held
        .as_ref()
        .filter(|live| !is_happy_to_wait(live))
    else {
        return Ok(true);
    };
    if must_redeclare(m, live.player) {
        return Ok(true);
    }
    if live.block_replacement.is_some() || declaration.replacement.is_some() {
        return Ok(false);
    }
    may_release_live_declaration(m, live, declaration.command)
}

const ONCE_PER_TURN: [Action; 5] = [
    Action::Blitz,
    Action::Pass,
    Action::Handoff,
    Action::Foul,
    Action::ThrowTeamMate,
];

fn is_once_per_turn(action: Action) -> bool {
    ONCE_PER_TURN.contains(&action)
}

fn may_release_live_declaration(
    m: &mut Match,
    live: &Active,
    command: &DeclareAction,
) -> Flow<bool> {
    let Some(reason) = is_action_committed(m, live.player) else {
        return Ok(true);
    };
    let is_switching = live.player == command.player && live.action != Some(command.action);
    let is_stuck =
        is_switching || reason == CommitReason::Gate || live.action.is_some_and(is_once_per_turn);
    if is_stuck {
        let notice = format!(
            "Cannot change the declared Action — {}.",
            describe_commit_reason(reason)
        );
        m.emit(Event::Notification(notice))?;
    }
    Ok(!is_stuck)
}

fn declaring(command: &DeclareAction) -> Declaring {
    let DeclareAction {
        player,
        action,
        against,
        team_mate_mode,
        ..
    } = *command;
    Declaring {
        player,
        action,
        choices: DeclarationChoices {
            block_replacement: None,
            against,
            team_mate_mode,
        },
    }
}

fn squares_beside_reach(m: &Match, player: &Player) -> SquareSet {
    let ground = Ground::of(&m.format, m.everyone());
    let mut ends = squares_in_reach(m, &ground, player);
    player.at.into_iter().for_each(|at| ends.insert(at));
    ends.beside()
}

fn is_replacement_allowed(m: &Match, declaration: &Declaration) -> Flow<bool> {
    let command = declaration.command;
    let (action, direct) = (
        command.action,
        block_replacement_for_direct_action(command.action),
    );
    let is_blitz = action == Action::Blitz;
    if command.block_replacement.is_some() && !is_blitz && direct != command.block_replacement {
        return Ok(false);
    }
    let Some(replacement) = declaration.replacement else {
        return Ok(true);
    };
    let attacker = m.player(command.player)?;
    if !attacker.has(block_replacement_skill(replacement)) {
        return Ok(false);
    }
    let opponents: Vec<&Player> = m.opponents_of(attacker.team).collect();
    if !is_blitz {
        return Ok(
            legal_block_replacement_targets(attacker, &opponents, replacement)
                .next()
                .is_some(),
        );
    }
    let intent = declaring(&DeclareAction {
        team_mate_mode: None,
        ..command.clone()
    });
    let near = squares_beside_reach(m, attacker);
    Ok(can_declare_action(m, intent)
        && has_reachable_block_replacement_target(HasReachableBlockReplacementTargetArgs {
            attacker,
            opponents: &opponents,
            near: &near,
            replacement,
        }))
}

fn expire_activation_conditions(m: &mut Match, player: PlayerId) -> Flow {
    for kind in [ConditionKind::Distracted, ConditionKind::EyeGouged] {
        if m.player(player)?.has_condition(kind) {
            m.player_mut(player)?.remove_condition(kind);
            m.emit_status(player)?;
        }
    }
    Ok(())
}

fn can_secure_any_ball(m: &Match, player: &Player) -> bool {
    let others: Vec<&Player> = m
        .everyone()
        .filter(|other| other.id != player.id && other.at.is_some())
        .collect();
    m.balls
        .iter()
        .any(|ball| can_secure_ball(player, ball.at, &others))
}

fn is_move_refused(m: &mut Match, player: PlayerId, action: Action) -> Flow<bool> {
    let mover = m.player(player)?;
    let is_secure = action == Action::SecureBall;
    let is_stuck =
        mover.has_condition(ConditionKind::Rooted) && (is_secure || action == Action::Move);
    if !is_stuck && (!is_secure || can_secure_any_ball(m, mover)) {
        return Ok(false);
    }
    let notice = if is_stuck {
        format!("{} is Rooted and cannot Move!", mover.name())
    } else {
        "Secure the Ball needs a loose ball with no Standing opponent within 2 squares".into()
    };
    m.emit(Event::Notification(notice))?;
    Ok(true)
}

fn can_declare_move_first(player: &Player) -> bool {
    matches!(player.status, Status::Active | Status::Prone)
}

fn skill_for(skills: &[(Action, Skill)], action: Action) -> Option<Skill> {
    skills
        .iter()
        .find(|(needed_for, _)| *needed_for == action)
        .map(|(_, skill)| *skill)
}

fn do_traits_allow(m: &Match, player: &Player, action: Action) -> bool {
    let is_standing = player.is(Status::Active);
    if action != Action::BallAndChain && player.has(Skill::BallAndChain) && is_standing {
        return false;
    }
    if action == Action::Block {
        return is_standing || (player.is(Status::Prone) && player.has(Skill::JumpUp));
    }
    if action == Action::MultipleBlock {
        return is_standing && player.has(Skill::MultipleBlock);
    }
    do_other_traits_allow(m, player, action)
}

fn do_other_traits_allow(m: &Match, player: &Player, action: Action) -> bool {
    if action == Action::ThrowTeamMate {
        return can_declare_move_first(player)
            && (player.has(Skill::ThrowTeamMate) || player.has(Skill::KickTeamMate));
    }
    if action == Action::Punt && m.turn.has_punted {
        return false;
    }
    if let Some(skill) = skill_for(&MOVE_FIRST_ACTION_SKILLS, action) {
        return can_declare_move_first(player) && player.has(skill);
    }
    skill_for(&STANDING_ACTION_SKILLS, action)
        .is_none_or(|skill| player.is(Status::Active) && player.has(skill))
}

fn do_rules_refuse(m: &mut Match, player: PlayerId, action: Action) -> Flow<bool> {
    let declaring = m.player(player)?;
    let has_ball = ball_on_square(m, declaring.at);
    let mut ctx = ActionDeclaredContext {
        player: declaring,
        action,
        has_ball,
        refused: false,
        triggers: Vec::new(),
    };
    fold_action_declared(&mut ctx);
    let (is_refused, triggers) = (ctx.refused, ctx.triggers);
    m.announce(triggers)?;
    Ok(is_refused)
}

fn declaration_rules_refuse(m: &mut Match, player: PlayerId, action: Action) -> Flow<bool> {
    Ok(is_move_refused(m, player, action)?
        || !do_traits_allow(m, m.player(player)?, action)
        || do_rules_refuse(m, player, action)?)
}

fn is_blitz_out_of_reach(m: &Match, command: &DeclareAction) -> Flow<bool> {
    let blitzer = m.player(command.player)?;
    let is_checked = blitzer.at.is_some() && m.teams.len() > 2 && command.action == Action::Blitz;
    if !is_checked {
        return Ok(false);
    }
    let near = squares_beside_reach(m, blitzer);
    let mut rivals = command.against.into_iter().flat_map(|team| m.squad(team));
    Ok(!rivals.any(|rival| can_blitz_to(rival, &near)))
}

fn record_declaration(m: &mut Match, declaration: &Declaration) -> Flow<bool> {
    let command = declaration.command;
    if !can_declare_action(m, declaring(command)) || is_blitz_out_of_reach(m, command)? {
        return Ok(false);
    }
    finish_on_switch(m, declaration)?;
    let known = m
        .active
        .as_ref()
        .filter(|prior| prior.player == command.player)
        .and_then(|prior| prior.stalling);
    let stalling = match known {
        Some(stalling) => stalling,
        None => could_score_without_dice(m, m.player(command.player)?),
    };
    let mut intent = declaring(command);
    intent.choices.block_replacement = declaration.replacement;
    if !player_action_manager::declare_action(m, intent)? {
        return Ok(false);
    }
    let Some(declared) = &mut m.active else {
        return fault("Declared action did not establish an active player");
    };
    declared.stalling = Some(stalling);
    finish_declaration(m, declaration)?;
    Ok(true)
}

fn finish_declaration(m: &mut Match, declaration: &Declaration) -> Flow {
    let DeclareAction {
        player,
        action,
        razzle_dazzle,
        ..
    } = *declaration.command;
    let movement_used = m.turn.movement_used.count(player);
    let own = declaration
        .held
        .as_ref()
        .filter(|held| held.player == player);
    let Some(declared) = &mut m.active else {
        return Ok(());
    };
    if let Some(first) = declaration.first_action {
        let actions = Vec::from([first, action]);
        declared.razzle = Some(Razzle {
            actions,
            awaiting_second: None,
            movement_before: Some(movement_used),
        });
        declared.bloodlust_unsated = own
            .and_then(|held| held.bloodlust_unsated)
            .filter(|is_unsated| *is_unsated);
        return Ok(());
    }
    if razzle_dazzle == Some(true) {
        let actions = Vec::from([action]);
        declared.razzle = Some(Razzle {
            actions,
            awaiting_second: None,
            movement_before: None,
        });
    }
    if own.is_some_and(|held| held.squig_rage_settled == Some(true)) {
        declared.squig_rage_settled = Some(true);
    }
    if does_roll_to_act(m.player(player)?) {
        m.add_next(move |m| activation_gate(m, ActivationGates { player, action }))?;
    }
    Ok(())
}
