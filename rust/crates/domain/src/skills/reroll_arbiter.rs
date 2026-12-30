use alloc::vec::Vec;

use crate::{
    events::{DriveEffectExpired, Event, SkillTriggered},
    game::{Flow, Match},
    ids::{PlayerId, TeamId},
    kickoff::{
        drive_effects::{consume_free_reroll, free_rerolls_for},
        kick_record::kickoff_turn_of,
    },
    rules::team_rerolls::{current_half, spend_team_reroll, team_rerolls_left},
    skill::Skill,
    state::{
        player::Player,
        turn::LeaderRerolls,
        usage::{Period, SkillUse, TurnUsage, UsageStage, UsageTurn},
    },
};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum TeamRerollKind {
    Free,
    Team,
    Leader,
}

const fn covers_every_failed_roll(skill: Skill) -> bool {
    matches!(skill, Skill::Catch | Skill::Pass | Skill::SureHands)
}

pub fn begin_half(m: &mut Match) -> Flow {
    let half = current_half(m);
    let does_refill = m.format.rules.format.do_rerolls_refill_at_half;
    if m.leader_rerolls
        .as_ref()
        .is_some_and(|held| held.half == half || !does_refill)
    {
        return Ok(());
    }
    let teams = m
        .team_ids()
        .filter(|team| !does_refill || on_pitch_leader(m, *team).is_some())
        .collect();
    m.leader_rerolls = Some(LeaderRerolls { half, teams });
    Ok(())
}

fn on_pitch_leader(m: &Match, team: TeamId) -> Option<&Player> {
    m.squad(team)
        .find(|player| player.at.is_some() && player.has(Skill::Leader))
}

fn leader_reroll_available(m: &Match, team: TeamId) -> bool {
    m.leader_rerolls
        .as_ref()
        .is_some_and(|held| held.teams.contains(&team))
        && on_pitch_leader(m, team).is_some()
}

fn turn_key(m: &Match) -> UsageTurn {
    let period = match (m.turn.extra_time, m.turn.is_half2) {
        (true, _) => Period::ExtraTime,
        (false, true) => Period::SecondHalf,
        (false, false) => Period::FirstHalf,
    };
    let stage = if kickoff_turn_of(m).is_some() {
        UsageStage::Kickoff
    } else {
        UsageStage::Turn
    };
    UsageTurn {
        team: m.turn.team,
        number: m.turn.number,
        period,
        stage,
    }
}

fn spent(m: &Match) -> Option<&TurnUsage> {
    m.turn_usage
        .as_ref()
        .filter(|usage| usage.turn == turn_key(m))
}

fn spend(m: &mut Match) -> &mut TurnUsage {
    let turn = turn_key(m);
    if spent(m).is_none() {
        m.turn_usage = None;
    }
    m.turn_usage.get_or_insert_with(|| TurnUsage::new(turn))
}

#[must_use]
pub fn skill_reroll_available(m: &Match, player: PlayerId, skill: Skill) -> bool {
    covers_every_failed_roll(skill) || once_available(m, player, skill)
}

#[must_use]
pub fn team_reroll_available(m: &Match, team: TeamId) -> bool {
    next_team_reroll(m, team).is_some()
}

#[must_use]
pub fn next_team_reroll(m: &Match, team: TeamId) -> Option<TeamRerollKind> {
    if m.turn.team != Some(team) || spent(m).is_some_and(|usage| usage.teams.contains(&team)) {
        return None;
    }
    if free_rerolls_for(m, team) > 0 {
        return Some(TeamRerollKind::Free);
    }
    if team_rerolls_left_for(m, team) > 0 {
        return Some(TeamRerollKind::Team);
    }
    leader_reroll_available(m, team).then_some(TeamRerollKind::Leader)
}

#[must_use]
pub fn team_rerolls_left_for(m: &Match, team: TeamId) -> i32 {
    m.find_team(team)
        .map_or(0, |team| team_rerolls_left(m, team))
}

#[must_use]
pub fn veteran_reroll_available(m: &Match, player: PlayerId) -> bool {
    let has_used = m
        .veteran_rerolls_used
        .as_ref()
        .is_some_and(|used| used.contains(&player));
    !has_used && m.find(player).is_some_and(|player| player.card.veteran)
}

pub fn consume_veteran_reroll(m: &mut Match, player: PlayerId) -> Flow {
    m.veteran_rerolls_used.get_or_insert_default().push(player);
    m.emit(Event::SkillTriggered(SkillTriggered {
        player,
        skill: "Veteran".into(),
        effect: "Veteran: spent the once-per-game re-roll".into(),
        outcome: None,
    }))
}

pub fn consume_skill_reroll(m: &mut Match, player: PlayerId, skill: Skill) -> Flow {
    if covers_every_failed_roll(skill) {
        Ok(())
    } else {
        consume_once(m, player, skill)
    }
}

#[must_use]
pub fn once_available(m: &Match, player: PlayerId, skill: Skill) -> bool {
    !spent(m).is_some_and(|usage| usage.once.contains(&SkillUse { player, skill }))
}

fn add_once<T: PartialEq>(list: &mut Vec<T>, entry: T) {
    if !list.contains(&entry) {
        list.push(entry);
    }
}

pub fn consume_once(m: &mut Match, player: PlayerId, skill: Skill) -> Flow {
    add_once(&mut spend(m).once, SkillUse { player, skill });
    Ok(())
}

#[must_use]
pub fn uses_this_turn(m: &Match, player: PlayerId, skill: Skill) -> i32 {
    spent(m).map_or(0, |usage| usage.times(SkillUse { player, skill }))
}

pub fn consume_use(m: &mut Match, player: PlayerId, skill: Skill) -> Flow {
    spend(m).count(SkillUse { player, skill });
    Ok(())
}

pub fn mark_team_reroll_used(m: &mut Match, team: TeamId) -> Flow {
    add_once(&mut spend(m).teams, team);
    Ok(())
}

fn spend_leader_reroll(m: &mut Match, team: TeamId) -> Flow {
    let Some(leader) = on_pitch_leader(m, team).map(|player| player.id) else {
        return Ok(());
    };
    let Some(held) = m
        .leader_rerolls
        .as_mut()
        .filter(|held| held.teams.contains(&team))
    else {
        return Ok(());
    };
    held.teams.retain(|holder| *holder != team);
    let effect = "Leader: spent the team's Leader Re-roll";
    m.emit(Event::SkillTriggered(SkillTriggered::of(
        leader,
        Skill::Leader,
        effect,
    )))
}

pub fn consume_team_reroll(m: &mut Match, team: TeamId) -> Flow {
    mark_team_reroll_used(m, team)?;
    if consume_free_reroll(m, team)? {
        m.emit(Event::DriveEffectExpired(DriveEffectExpired {
            team,
            effect: "free-team-reroll".into(),
            detail: "Brilliant Coaching free re-roll spent".into(),
        }))?;
        return m.emit(Event::Notification(
            "Brilliant Coaching: free re-roll spent".into(),
        ));
    }
    if spend_team_reroll(m, team)? {
        Ok(())
    } else {
        spend_leader_reroll(m, team)
    }
}
