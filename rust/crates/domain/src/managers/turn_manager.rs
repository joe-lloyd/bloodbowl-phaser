use alloc::{format, string::String, vec::Vec};

use crate::{
    events::{
        Announce, AnnouncementKind, Event, KickoffTurnEnded, KickoffTurnStarted, LogEntry,
        LogEntryCategory, PhaseChanged, TurnEnded, TurnStarted, Turnover, UiTurnover,
    },
    game::{Flow, Match},
    ids::{PlayerId, TeamId},
    json::{Json, Record},
    kickoff::{
        kick_record::{finish_turn, kickoff_turn_of},
        kickoff_turn::{
            KickoffTurnStart, OpenedKickoffTurn, closed_kickoff_turn, is_turn_running,
            opened_kickoff_turn, unspent_turn,
        },
    },
    service::turn_hooks::{handle_turn_ending, turn_end_hazards},
    state::{
        kick::KickStep,
        moves::Rotation,
        player::Player,
        turn::Turn,
        words::{Phase, Status, SubPhase},
    },
    validators::activation_validator::has_available_players,
};

const LAST_ACTIVATION_MS: u32 = 500;
const COUNTER_CLOCKWISE: i32 = -1;

#[must_use]
pub fn possessive(name: &str) -> String {
    if name.ends_with(['s', 'S']) {
        format!("{name}'")
    } else {
        format!("{name}'s")
    }
}

fn replace_turn(m: &mut Match, turn: Turn) {
    m.turn = turn;
    m.notes.turn_serial = m.notes.turn_serial.wrapping_add(1);
}

pub fn seed_turn_counts(m: &mut Match, turn_number: i32) -> Flow {
    m.turns.counts = m.team_ids().map(|team| (team, turn_number)).collect();
    Ok(())
}

fn activate_players(m: &mut Match) {
    for player in m
        .players
        .iter_mut()
        .filter(|player| player.at.is_some() && player.is(Status::Reserve))
    {
        player.status = Status::Active;
    }
}

fn announce_phase(m: &mut Match, phase: Phase) -> Flow {
    m.emit(Event::PhaseChanged(PhaseChanged {
        phase,
        sub_phase: m.sub_phase,
        active_team: None,
    }))
}

pub fn start_game(m: &mut Match, kicking_team: TeamId) -> Flow {
    m.phase = Phase::Play;
    m.turns.drive_kicking_team = Some(kicking_team);
    m.turns.first_half_kicking_team.get_or_insert(kicking_team);
    let (home, away) = m.pair()?;
    let receiving_team = if kicking_team == home { away } else { home };
    m.sub_phase = Some(SubPhase::TurnReceiving);
    m.active_team = Some(receiving_team);
    activate_players(m);
    start_turn(m, receiving_team)?;
    announce_phase(m, Phase::Play)
}

pub fn begin_half(m: &mut Match, first: TeamId, rotation: Rotation) -> Flow {
    m.turns.rotation = match rotation {
        Rotation::Clockwise => None,
        Rotation::CounterClockwise => Some(COUNTER_CLOCKWISE),
    };
    m.sub_phase = Some(SubPhase::TurnReceiving);
    activate_players(m);
    start_turn(m, first)
}

fn turn_started(turn: &Turn, team: TeamId) -> TurnStarted {
    TurnStarted {
        team,
        turn_number: turn.number,
        is_half2: turn.is_half2,
        extra_time: turn.extra_time.then_some(true),
        activated: Json::Record(Record::new()),
        spend: turn.spend.clone(),
        has_thrown_team_mate: turn.has_thrown_team_mate,
        has_kicked_team_mate: turn.has_kicked_team_mate,
        has_thrown_bomb: turn.has_thrown_bomb,
        has_punted: None,
        has_secured_ball: None,
        ends_after_activation: None,
        scoring_teams: None,
        movement_used: Json::Record(Record::new()),
    }
}

fn stunned_on_pitch(m: &Match, team: TeamId) -> Vec<PlayerId> {
    let is_stunned = |player: &&Player| player.is(Status::Stunned) && player.at.is_some();
    m.squad(team)
        .filter(is_stunned)
        .map(|player| player.id)
        .collect()
}

pub fn start_turn(m: &mut Match, team: TeamId) -> Flow {
    m.phase = Phase::Play;
    m.active_team = Some(team);
    m.turns.turnover = false;
    m.active = None;
    if let Some(kicking_team) = m.turns.drive_kicking_team {
        m.sub_phase = Some(if team == kicking_team {
            SubPhase::TurnKicking
        } else {
            SubPhase::TurnReceiving
        });
    }
    announce_phase(m, Phase::Play)?;
    m.turns.counts.add(team, 1);
    let number = get_turn_number(m, team);
    let turn = Turn {
        team: Some(team),
        number,
        ..unspent_turn(&m.turn)
    };
    replace_turn(m, turn);
    m.turns.stunned_at_start = Some(stunned_on_pitch(m, team));
    m.emit(Event::TurnStarted(turn_started(&m.turn, team)))?;
    announce_turn_start(m, team)
}

fn announce_turn_start(m: &mut Match, team: TeamId) -> Flow {
    let headline = format!("{} Turn", possessive(m.team(team)?.name()));
    let subtitle = Some(format!("Turn {}", m.turn.number));
    m.emit(Event::Announce(Announce {
        kind: AnnouncementKind::TurnStarted,
        headline,
        subtitle,
    }))
}

pub fn start_kickoff_turn(m: &mut Match, start: &KickoffTurnStart) -> Flow<bool> {
    let players: Vec<&Player> = m.everyone().collect();
    let Some(OpenedKickoffTurn { turn, step }) = opened_kickoff_turn(m, start, &players) else {
        return Ok(false);
    };
    let Some(kick) = &mut m.kick else {
        return Ok(false);
    };
    kick.step = Some(KickStep::Play(step));
    m.turns.turnover = false;
    m.active = None;
    m.active_team = Some(start.team);
    replace_turn(m, turn);
    m.emit(Event::KickoffTurnStarted(KickoffTurnStarted {
        event: start.event,
        team: start.team,
    }))?;
    Ok(true)
}

pub fn close_kickoff_turn(m: &mut Match) -> Flow {
    let Some(kickoff) = kickoff_turn_of(m).cloned() else {
        return Ok(());
    };
    if let Some(kick) = &mut m.kick {
        kick.step = None;
    }
    m.turns.turnover = false;
    m.active = None;
    m.active_team = kickoff.resume.active_team;
    let turn = closed_kickoff_turn(&m.turn, &kickoff);
    replace_turn(m, turn);
    m.emit(Event::KickoffTurnEnded(KickoffTurnEnded {
        event: kickoff.event,
    }))
}

pub fn end_turn(m: &mut Match) -> Flow {
    if m.notes.is_handover_pending || m.turns.turnover {
        return Ok(());
    }
    m.wait_for_moments();
    if let Some(kickoff) = kickoff_turn_of(m) {
        let (event, team) = (kickoff.event, m.turn.team);
        close_kickoff_turn(m)?;
        return team.map_or(Ok(()), |team| finish_turn(m, event, team));
    }
    let Some(team) = m.active_team else {
        return Ok(());
    };
    turn_stunned_over(m, team)?;
    m.emit(Event::TurnEnded(TurnEnded { team }))?;
    handle_turn_ending(m, team)?;
    if turn_end_hazards(m, team)? {
        hand_over_when_settled(m, team);
        return Ok(());
    }
    begin_next_turn(m, team)
}

fn turn_stunned_over(m: &mut Match, team: TeamId) -> Flow {
    let stunned = m
        .turns
        .stunned_at_start
        .replace(Vec::new())
        .unwrap_or_default();
    for player in stunned_on_pitch(m, team)
        .into_iter()
        .filter(|player| stunned.contains(player))
    {
        m.player_mut(player)?.status = Status::Prone;
        m.emit_status(player)?;
    }
    Ok(())
}

fn hand_over_when_settled(m: &mut Match, team: TeamId) {
    m.notes.is_handover_pending = true;
    m.notes.is_between_turns = true;
    let serial = m.notes.turn_serial;
    m.when_idle(move |m| {
        m.notes.is_handover_pending = false;
        m.notes.is_between_turns = false;
        if m.notes.turn_serial == serial && m.phase == Phase::Play {
            begin_next_turn(m, team)
        } else {
            Ok(())
        }
    });
}

const fn rotation(m: &Match) -> Rotation {
    if m.turns.rotation.is_none() {
        Rotation::Clockwise
    } else {
        Rotation::CounterClockwise
    }
}

fn begin_next_turn(m: &mut Match, current: TeamId) -> Flow {
    let order = m.play_order_after(current, rotation(m));
    match order.into_iter().find(|team| turns_left(m, *team) > 0) {
        Some(next) => start_turn(m, next),
        None => m.half_over(),
    }
}

pub fn skip_next_turn(m: &mut Match, team: TeamId) -> Flow {
    let skipped = get_turn_number(m, team)
        .saturating_add(1)
        .min(m.format.rules.turns_per_half);
    m.turns.counts.set(team, skipped);
    Ok(())
}

#[must_use]
pub fn is_half_exhausted(m: &Match) -> bool {
    m.team_ids().all(|team| turns_left(m, team) == 0)
}

pub fn finish_activation(m: &mut Match, player: PlayerId) -> Flow {
    if !is_turn_running(m) {
        return Ok(());
    }
    if !m.turn.activated.contains(&player) {
        m.turn.activated.push(player);
        m.emit(Event::PlayerActivated(player))?;
    }
    if !m.turn.ends_after_activation && someone_can_act(m) {
        return Ok(());
    }
    let serial = m.notes.turn_serial;
    let is_cut_short = m.turn.ends_after_activation;
    m.when_idle(move |m| {
        if m.notes.turn_serial == serial && is_turn_running(m) {
            if !is_cut_short {
                m.wait(LAST_ACTIVATION_MS);
            }
            end_turn(m)
        } else {
            Ok(())
        }
    });
    Ok(())
}

fn someone_can_act(m: &Match) -> bool {
    m.active_team
        .and_then(|team| m.find_team(team))
        .is_none_or(|team| has_available_players(m, team))
}

pub fn check_turnover(m: &mut Match, reason: &str) -> Flow<Option<UiTurnover>> {
    if m.notes.is_between_turns || m.turns.turnover {
        return Ok(None);
    }
    m.turns.turnover = true;
    let Some(team) = m.active_team else {
        return Ok(None);
    };
    let active = m.active.as_ref().and_then(|active| m.find(active.player));
    let player_name = active.map(|player| player.name().into());
    let who = active.map_or_else(
        || m.find_team(team).map_or("", |team| team.name()),
        Player::name,
    );
    let entry = LogEntry {
        category: LogEntryCategory::Action,
        headline: "TURNOVER".into(),
        detail: Some(format!("{who}: {reason}")),
        roll: None,
        team: Some(team),
    };
    m.emit(Event::LogEntry(entry))?;
    m.emit(Event::Turnover(Turnover { team }))?;
    Ok(Some(UiTurnover {
        team,
        reason: reason.into(),
        player_name,
    }))
}

pub fn complete_turnover(m: &mut Match) -> Flow {
    if !m.turns.turnover {
        return Ok(());
    }
    m.turns.turnover = false;
    if is_turn_running(m) {
        end_turn(m)
    } else {
        Ok(())
    }
}

#[must_use]
pub fn get_turn_number(m: &Match, team: TeamId) -> i32 {
    m.turns.counts.count(team)
}

#[must_use]
pub fn turns_left(m: &Match, team: TeamId) -> i32 {
    m.format
        .rules
        .turns_per_half
        .saturating_sub(get_turn_number(m, team))
        .max(0)
}

pub fn move_turn_markers(m: &mut Match, delta: i32) -> Flow {
    let last = m.format.rules.turns_per_half;
    let moved = m.team_ids().map(|team| {
        (
            team,
            get_turn_number(m, team)
                .saturating_add(delta)
                .clamp(0, last),
        )
    });
    m.turns.counts = moved.collect();
    Ok(())
}

#[must_use]
pub const fn has_game_started(m: &Match) -> bool {
    m.turns.first_half_kicking_team.is_some()
}
