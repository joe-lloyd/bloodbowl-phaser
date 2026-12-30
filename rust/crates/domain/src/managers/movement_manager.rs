use alloc::{sync::Arc, vec::Vec};

use crate::{
    commands::MoveStep,
    events::{SkillOutcome, SkillTriggered},
    game::{Flow, Match, fault},
    ids::PlayerId,
    kickoff::drive_effects::{effective_ma, with_drive_modifiers},
    managers::{
        jump_action, move_action,
        movement_shared::{finish_if_spent, is_held_fast, movement_used, rise, stand_to_move},
    },
    rolls::Check,
    rules::square_set::SquareSet,
    skill::Skill,
    skills::movement::{move_allowance, rush_allowance, stand_up_cost},
    square::Square,
    state::{
        player::Player,
        words::{Action, Stat, Status},
    },
    validators::{
        jump_reach::{Ground, MoveReach, Runner, distances, reach_with_jumps},
        movement_squares::ReachableSquare,
        movement_validator::{
            FindReachableSquaresArgs, find_adjacent_squares, find_reachable_squares,
        },
    },
};

fn with_movement_left(m: &Match, player: &Player, used: i32) -> Player {
    let left = effective_ma(m, player) - used;
    let left = if player.is(Status::Prone) {
        (left - stand_up_cost(player)).max(0)
    } else {
        left
    };
    let mut proxy = player.clone();
    proxy.stats.ma = i8::try_from(left).unwrap_or(i8::MAX);
    proxy
}

#[must_use]
pub fn get_available_movements(
    m: &Match,
    player: &Player,
    reach: MoveReach,
) -> Vec<ReachableSquare> {
    if !player
        .at
        .is_some_and(|_| m.active_team == Some(player.team) && !is_held_fast(player))
    {
        return Vec::new();
    }
    let used = movement_used(m, player.id);
    if used >= move_allowance(&with_drive_modifiers(m, player)) {
        return Vec::new();
    }
    let opponents: Vec<&Player> = m
        .opponents_of(player.team)
        .filter(|rival| rival.at.is_some())
        .collect();
    let teammates: Vec<&Player> = m.teammates_of(player.id).collect();
    let proxy = with_movement_left(m, player, used);
    let args = FindReachableSquaresArgs {
        player: &proxy,
        opponents: &opponents,
        teammates: &teammates,
    };
    match reach {
        MoveReach::Step => find_adjacent_squares(&m.format, args),
        MoveReach::Walk => find_reachable_squares(&m.format, args),
        MoveReach::Jump => jump_distances(m, &proxy),
    }
}

fn jump_distances(m: &Match, player: &Player) -> Vec<ReachableSquare> {
    let Some(start) = player.at else {
        return Vec::new();
    };
    let ground = Ground::of(&m.format, m.everyone().filter(|p| p.id != player.id));
    let runner = Runner {
        player,
        start,
        squares: move_allowance(player),
    };
    let mut reached = Vec::new();
    distances((&m.format, &ground), runner, |cost, front| {
        reached.extend(front.iter().map(|square| ReachableSquare { square, cost }));
    });
    reached
}

#[must_use]
pub fn squares_in_reach(m: &Match, ground: &Ground, player: &Player) -> SquareSet {
    let is_free = m.active_team == Some(player.team) && !is_held_fast(player);
    let Some(start) = player.at.filter(|_| is_free) else {
        return SquareSet::default();
    };
    let used = movement_used(m, player.id);
    let left = effective_ma(m, player) - used;
    if left + rush_allowance(player) <= 0 {
        return SquareSet::default();
    }
    let left = if player.is(Status::Prone) {
        (left - stand_up_cost(player)).max(0)
    } else {
        left
    };
    let squares = left + rush_allowance(player);
    reach_with_jumps(
        &m.format,
        ground,
        Runner {
            player,
            start,
            squares,
        },
    )
}

fn may_jump_up_to_block(m: &Match, player: &Player) -> bool {
    let active = m.active_as(player.id);
    active.is_some_and(|active| active.action == Some(Action::Block)) && player.has(Skill::JumpUp)
}

fn jump_up_to_block(m: &mut Match, player: PlayerId) -> Flow {
    let riser = m.player(player)?;
    let card = Arc::clone(&riser.card);
    let check = Check {
        reason: "Jump Up (stand to Block)",
        target: riser.stats.get(Stat::Ag),
        modifier: 1,
        player: Some(&card.name),
        team: Some(riser.team),
    };
    let (effect, outcome) = if m.roll_skill_check(check)?.success {
        ("Jump Up: stood up to make a Block", SkillOutcome::Passed)
    } else {
        (
            "Jump Up: failed the stand-up test — Action wasted",
            SkillOutcome::Failed,
        )
    };
    m.announce(alloc::vec![
        SkillTriggered::of(player, Skill::JumpUp, effect).ending(outcome)
    ])?;
    if outcome == SkillOutcome::Passed {
        rise(m, player, 0)
    } else {
        m.finish_activation(player)
    }
}

pub fn stand_up(m: &mut Match, player: PlayerId) -> Flow {
    let riser = m.player(player)?;
    if !riser.is(Status::Prone) {
        return fault("Player is not prone");
    }
    if may_jump_up_to_block(m, riser) {
        return jump_up_to_block(m, player);
    }
    let view = with_drive_modifiers(m, riser);
    if movement_used(m, player) + stand_up_cost(&view) > move_allowance(&view) {
        return fault("Not enough movement to stand up");
    }
    if stand_to_move(m, player)? {
        finish_if_spent(m, player)
    } else {
        Ok(())
    }
}

pub fn move_player(m: &mut Match, player: PlayerId, path: &[MoveStep]) -> Flow {
    move_action::move_player(m, player, path)
}

pub fn jump_player(m: &mut Match, player: PlayerId, target: Square) -> Flow {
    jump_action::jump_player(m, player, target)
}
