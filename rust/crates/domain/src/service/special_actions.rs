use alloc::format;

use crate::{
    commands::{self, SpecialAction, SpecialActionUse},
    events::Event,
    game::{Flow, Match, fault},
    ids::PlayerId,
    kickoff::{drive_effects::with_drive_modifiers, kickoff_turn::is_turn_running},
    managers::{
        block_manager::start_ball_and_chain_block, block_push_chain::start_ball_and_chain_push,
        dump_off::offer_dump_off,
    },
    operations::{
        ball_and_chain_operation::{self, BallAndChain},
        bombardier_operation::{Bombardier, bombardier},
        breathe_fire_operation::breathe_fire,
        chainsaw_attack_operation::chainsaw_attack,
        chomp_operation::chomp,
        foul_operation::{Foul, foul},
        hypnotic_gaze_operation::hypnotic_gaze,
        in_order_operation::from_rest,
        projectile_vomit_operation::projectile_vomit,
        special_action_target::Duel,
        stab_operation::stab,
        throw_teammate_operation::{self, ThrowTeammate},
    },
    rules::{
        block_replacements::is_legal_block_replacement_target,
        turn_spend::{outside_target, throw_player},
    },
    service::{
        activation::cannot_act_now,
        block_actions::mark_blitz_block_used,
        rush::{RushAttempt, rush_succeeds, trip_on_the_rush},
    },
    skill::Skill,
    skills::movement::move_allowance,
    square::Square,
    state::{
        moves::ChainSquare,
        player::Player,
        turn::Active,
        words::{Action, BlockReplacement, Phase, Status, TeamMateMode},
    },
};

fn declared_by(m: &Match, player: PlayerId) -> Option<&Active> {
    m.active.as_ref().filter(|active| active.player == player)
}

fn has_declared(m: &Match, player: PlayerId, action: Action) -> bool {
    declared_by(m, player).is_some_and(|active| active.action == Some(action))
}

fn foul_refusal(m: &Match, fouler: &Player, at: Square) -> Option<alloc::string::String> {
    let name = fouler.name();
    if m.turns.turnover || !has_declared(m, fouler.id, Action::Foul) {
        return Some(format!("{name} has no Foul declared."));
    }
    if m.player_at(at).is_some_and(|target| outside_target(m.active.as_ref(), target.team)) {
        return Some(format!("{name} declared this Foul against another team."));
    }
    let is_beside = fouler.at.is_some_and(|from| from.is_beside(at));
    (!is_beside).then(|| format!("{name} must stand next to the player to Foul them."))
}

pub fn foul_player(m: &mut Match, fouler: PlayerId, target: Square) -> Flow {
    let player = m.player(fouler)?;
    if cannot_act_now(m, fouler) || m.phase != Phase::Play || player.at.is_none() {
        return Ok(());
    }
    if let Some(refusal) = foul_refusal(m, player, target) {
        return m.emit(Event::Notification(refusal));
    }
    m.add(move |m| foul(m, Foul { fouler, target }))
}

pub fn stab_player(m: &mut Match, attacker: PlayerId, target: PlayerId) -> Flow<bool> {
    if cannot_act_now(m, attacker) {
        return Ok(false);
    }
    let duel = Duel { attacker, target };
    match commit_block_replacement(m, duel, BlockReplacement::Stab)? {
        Gate::Refused => return Ok(false),
        Gate::Stopped => return Ok(true),
        Gate::Open => {}
    }
    if offer_dump_off(m, target)? {
        m.add(move |m| stab(m, duel))?;
    }
    Ok(true)
}

fn teammate_throw_mode(m: &Match, thrower: PlayerId) -> Flow<Option<TeamMateMode>> {
    let player = m.player(thrower)?;
    let (can_throw, can_kick) = (player.has(Skill::ThrowTeamMate), player.has(Skill::KickTeamMate));
    if !is_turn_running(m) || !player.is(Status::Active) || (!can_throw && !can_kick) {
        return Ok(None);
    }
    Ok(Some(if can_throw { TeamMateMode::Throw } else { TeamMateMode::Kick }))
}

fn throws_fresh(m: &Match, thrower: PlayerId, teammate: PlayerId) -> bool {
    let is_spent = m.format.rules.format.does_team_mate_throw_use_pass && m.turn.spend.thrown.contains(&teammate);
    has_declared(m, thrower, Action::ThrowTeamMate) && !is_spent
}

pub fn throw_teammate(m: &mut Match, request: &commands::ThrowTeammate) -> Flow {
    let commands::ThrowTeammate { thrower, teammate, swoop_facing, .. } = *request;
    let aim = Square::of(request.x, request.y);
    if cannot_act_now(m, thrower) {
        return Ok(());
    }
    let Some(default_mode) = teammate_throw_mode(m, thrower)?.filter(|_| throws_fresh(m, thrower, teammate)) else {
        return Ok(());
    };
    if m.format.rules.format.does_team_mate_throw_use_pass {
        m.turn.spend = throw_player(&m.turn.spend, teammate);
    }
    let declared = m.active.as_ref().and_then(|active| active.team_mate_mode);
    let mode = declared.or(request.mode).unwrap_or(default_mode);
    if swoop_facing.is_some() && !m.player(teammate)?.has(Skill::Swoop) {
        return fault("The thrown player does not have Swoop");
    }
    let op = ThrowTeammate { thrower, teammate, aim, mode, swoop_facing };
    m.add(move |m| throw_teammate_operation::throw_teammate(m, op))
}

fn may_perform(m: &Match, player: PlayerId, (skill, action): (Skill, Action)) -> Flow<bool> {
    let performer = m.player(player)?;
    let is_ready = performer.is(Status::Active) && performer.has(skill) && has_declared(m, player, action);
    Ok(is_ready && m.phase == Phase::Play && !cannot_act_now(m, player))
}

pub fn throw_bomb(m: &mut Match, thrower: PlayerId, target: Square) -> Flow {
    if !may_perform(m, thrower, (Skill::Bombardier, Action::ThrowBomb))? {
        return Ok(());
    }
    m.add(move |m| bombardier(m, Bombardier { thrower, target }))
}

pub fn ball_and_chain(m: &mut Match, fanatic: PlayerId, facing: Square) -> Flow {
    if !may_perform(m, fanatic, (Skill::BallAndChain, Action::BallAndChain))? {
        return Ok(());
    }
    m.add(move |m| ball_and_chain_operation::ball_and_chain(m, BallAndChain { fanatic, facing }))
}

pub fn ball_and_chain_collision(m: &mut Match, square: ChainSquare, target: PlayerId) -> Flow {
    m.marks.ball_and_chain = Some(square);
    if square.pushed_down.is_some() {
        start_ball_and_chain_push(m, square.fanatic, target)
    } else {
        start_ball_and_chain_block(m, square.fanatic, target)
    }
}

const fn replacement_of(action: SpecialAction) -> Option<BlockReplacement> {
    match action {
        SpecialAction::Chainsaw => Some(BlockReplacement::Chainsaw),
        SpecialAction::BreatheFire => Some(BlockReplacement::BreatheFire),
        SpecialAction::Chomp => Some(BlockReplacement::Chomp),
        SpecialAction::Vomit => Some(BlockReplacement::Vomit),
        SpecialAction::Gaze => None,
    }
}

const fn required_skill(action: SpecialAction) -> Skill {
    match action {
        SpecialAction::BreatheFire => Skill::BreatheFire,
        SpecialAction::Vomit => Skill::ProjectileVomit,
        SpecialAction::Gaze => Skill::HypnoticGaze,
        SpecialAction::Chainsaw => Skill::Chainsaw,
        SpecialAction::Chomp => Skill::MonstrousMouth,
    }
}

fn may_gaze(m: &Match, duel: Duel) -> Flow<bool> {
    let (attacker, target) = (m.player(duel.attacker)?, m.player(duel.target)?);
    let is_beside = attacker.at.zip(target.at).is_some_and(|(from, to)| from.is_beside(to));
    Ok(has_declared(m, duel.attacker, Action::Gaze)
        && is_beside
        && target.team != attacker.team
        && target.is(Status::Active))
}

pub fn perform_special_action(m: &mut Match, command: &SpecialActionUse) -> Flow<bool> {
    let SpecialActionUse { action, attacker, defender: target } = *command;
    let duel = Duel { attacker, target };
    if cannot_act_now(m, attacker) || !is_turn_running(m) || !m.player(attacker)?.is(Status::Active) {
        return Ok(false);
    }
    if let Some(replacement) = replacement_of(action) {
        match commit_block_replacement(m, duel, replacement)? {
            Gate::Refused => return Ok(false),
            Gate::Stopped => return Ok(true),
            Gate::Open => {}
        }
    } else if !may_gaze(m, duel)? {
        return Ok(false);
    }
    if !m.player(attacker)?.has(required_skill(action)) {
        return Ok(false);
    }
    queue_special_action(m, duel, action)?;
    Ok(true)
}

fn queue_special_action(m: &mut Match, duel: Duel, action: SpecialAction) -> Flow {
    let is_opponent = m.player(duel.target)?.team != m.player(duel.attacker)?.team;
    if is_opponent && !offer_dump_off(m, duel.target)? {
        return Ok(());
    }
    m.add(move |m| match action {
        SpecialAction::BreatheFire => breathe_fire(m, duel),
        SpecialAction::Vomit => projectile_vomit(m, duel),
        SpecialAction::Gaze => hypnotic_gaze(m, duel),
        SpecialAction::Chomp => chomp(m, duel),
        SpecialAction::Chainsaw => chainsaw_attack(m, duel),
    })
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum Gate {
    Refused,
    Stopped,
    Open,
}

const fn direct_action(replacement: BlockReplacement) -> Action {
    match replacement {
        BlockReplacement::Stab => Action::Stab,
        BlockReplacement::Chainsaw => Action::Chainsaw,
        BlockReplacement::BreatheFire => Action::BreatheFire,
        BlockReplacement::Chomp => Action::Chomp,
        BlockReplacement::Vomit => Action::Vomit,
    }
}

fn may_replace_block(m: &Match, duel: Duel, replacement: BlockReplacement) -> Flow<bool> {
    let (attacker, target) = (m.player(duel.attacker)?, m.player(duel.target)?);
    let is_declared = declared_by(m, duel.attacker).is_some_and(|active| {
        active.block_replacement == Some(replacement)
            && active.block_replacement_used != Some(true)
            && matches!(active.action, Some(action) if action == Action::Blitz || action == direct_action(replacement))
            && !outside_target(Some(active), target.team)
    });
    Ok(is_declared && is_turn_running(m) && is_legal_block_replacement_target(attacker, target, replacement))
}

fn commit_block_replacement(m: &mut Match, duel: Duel, replacement: BlockReplacement) -> Flow<Gate> {
    let attacker = duel.attacker;
    if !may_replace_block(m, duel, replacement)? {
        return Ok(Gate::Refused);
    }
    let is_blitz = has_declared(m, attacker, Action::Blitz);
    let is_block_used = declared_by(m, attacker).is_some_and(|active| active.blitz_block_used == Some(true));
    let used = m.turn.movement_used.count(attacker).saturating_add(1);
    let effective = with_drive_modifiers(m, m.player(attacker)?);
    let (allowance, ma) = (move_allowance(&effective), i32::from(effective.stats.ma));
    if is_blitz && (is_block_used || used > allowance) {
        return Ok(Gate::Refused);
    }
    mark_replacement_used(m, attacker)?;
    if !is_blitz {
        return Ok(Gate::Open);
    }
    mark_blitz_block_used(m);
    m.turn.movement_used.set(attacker, used);
    if used <= ma { Ok(Gate::Open) } else { rush_before_replacement(m, attacker, used.saturating_sub(ma)) }
}

fn mark_replacement_used(m: &mut Match, attacker: PlayerId) -> Flow {
    if let Some(active) = &mut m.active {
        active.block_replacement_used = Some(true);
    }
    m.commit_action(attacker)
}

fn rush_before_replacement(m: &mut Match, attacker: PlayerId, rush: i32) -> Flow<Gate> {
    let team = Some(m.player(attacker)?.team);
    if rush_succeeds(m, RushAttempt { attacker, rush, team })? {
        return Ok(Gate::Open);
    }
    from_rest(m, |m| {
        trip_on_the_rush(m, attacker)?;
        m.finish_activation(attacker)?;
        m.trigger_turnover("Failed Rush on Blitz special attack")
    })?;
    Ok(Gate::Stopped)
}
