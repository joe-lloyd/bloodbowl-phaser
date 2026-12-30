use alloc::borrow::Cow;

use crate::{
    game::{Flow, Match},
    ids::TeamId,
    state::{
        player::Player,
        turn::{DriveEffects, DriveModifiers},
        words::DriveCondition,
    },
};

const LEAST_ARMOUR: i32 = 2;

#[must_use]
pub fn empty_drive_effects() -> DriveEffects {
    DriveEffects::default()
}

pub fn get_drive_effects(m: &mut Match) -> &mut DriveEffects {
    m.drive_effects.get_or_insert_default()
}

#[must_use]
pub fn drive_effects_empty(effects: &DriveEffects) -> bool {
    effects.free_rerolls.is_empty()
        && effects.owed_assists.is_empty()
        && effects.modifiers.is_empty()
        && effects
            .conditions
            .as_ref()
            .is_none_or(alloc::vec::Vec::is_empty)
        && effects.flooded.is_none()
}

pub fn add_drive_condition(m: &mut Match, condition: DriveCondition) -> Flow {
    let conditions = get_drive_effects(m).conditions.get_or_insert_default();
    conditions.retain(|held| *held != condition);
    conditions.push(condition);
    Ok(())
}

#[must_use]
pub fn has_drive_condition(m: &Match, condition: DriveCondition) -> bool {
    let conditions = m
        .drive_effects
        .as_ref()
        .and_then(|effects| effects.conditions.as_ref());
    conditions.is_some_and(|conditions| conditions.contains(&condition))
}

fn modifiers_of<'a>(m: &'a Match, player: &Player) -> Option<&'a DriveModifiers> {
    m.drive_effects
        .as_ref()
        .and_then(|effects| effects.modifiers.get(player.id))
}

#[must_use]
pub fn misses_this_turn(m: &Match, player: &Player, turn_number: i32) -> bool {
    modifiers_of(m, player).is_some_and(|modifiers| modifiers.misses_turn == Some(turn_number))
}

#[must_use]
pub fn free_rerolls_for(m: &Match, team: TeamId) -> i32 {
    m.drive_effects
        .as_ref()
        .map_or(0, |effects| effects.free_rerolls.count(team))
}

pub fn consume_free_reroll(m: &mut Match, team: TeamId) -> Flow<bool> {
    let rerolls = &mut get_drive_effects(m).free_rerolls;
    let remaining = rerolls.count(team);
    if remaining <= 0 {
        return Ok(false);
    }
    if remaining == 1 {
        rerolls.remove(team);
    } else {
        rerolls.set(team, remaining.saturating_sub(1));
    }
    Ok(true)
}

#[must_use]
pub fn offensive_assist_bonus(m: &Match, team: TeamId, current_turn: i32) -> i32 {
    let owed = m
        .drive_effects
        .as_ref()
        .and_then(|effects| effects.owed_assists.get(team));
    i32::from(owed.is_some_and(|owed| !owed.used && owed.turn == current_turn))
}

pub fn consume_offensive_assist(m: &mut Match, team: TeamId, current_turn: i32) -> Flow {
    let owed = get_drive_effects(m).owed_assists.get_mut(team);
    if let Some(owed) = owed.filter(|owed| owed.turn == current_turn) {
        owed.used = true;
    }
    Ok(())
}

fn ma_modifier(m: &Match, player: &Player) -> i32 {
    modifiers_of(m, player)
        .and_then(|modifiers| modifiers.ma)
        .unwrap_or(0)
}

#[must_use]
pub fn effective_ma(m: &Match, player: &Player) -> i32 {
    i32::from(player.stats.ma)
        .saturating_add(ma_modifier(m, player))
        .max(0)
}

#[must_use]
pub fn effective_av(m: &Match, player: &Player) -> i32 {
    let modifier = modifiers_of(m, player)
        .and_then(|modifiers| modifiers.av)
        .unwrap_or(0);
    i32::from(player.stats.av)
        .saturating_add(modifier)
        .max(LEAST_ARMOUR)
}

#[must_use]
pub fn is_confined_to_reserves(m: &Match, player: &Player) -> bool {
    modifiers_of(m, player).is_some_and(|modifiers| modifiers.confined == Some(true))
}

#[must_use]
pub fn with_drive_modifiers<'a>(m: &Match, player: &'a Player) -> Cow<'a, Player> {
    if ma_modifier(m, player) == 0 {
        return Cow::Borrowed(player);
    }
    let mut slowed = player.clone();
    slowed.stats.ma = i8::try_from(effective_ma(m, player)).unwrap_or(i8::MAX);
    Cow::Owned(slowed)
}
