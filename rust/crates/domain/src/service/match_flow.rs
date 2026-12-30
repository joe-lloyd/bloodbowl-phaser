use alloc::format;

use crate::{
    deathbowl::flow as deathbowl,
    events::{Announce, AnnouncementKind, Event, PhaseChanged, Touchdown},
    game::{Flow, Match, fault},
    ids::{PlayerId, TeamId},
    inducements::drive_inducements::{holds_drive_inducements, pre_drive_inducements},
    managers::turn_manager::{is_half_exhausted, seed_turn_counts, skip_next_turn, turns_left},
    operations::end_drive_operations::{
        ClearPitch, StartNextDrive, TouchdownCelebration, clear_pitch, extra_time_kickoff,
        ko_recovery, start_next_drive, touchdown_celebration,
    },
    rules::{
        extra_time::{penalty_shootout, undecided},
        team_rerolls::replenish_team_rerolls,
    },
    service::{
        match_start::begin_coin_flip,
        scoreboard::{
            PairStandings, announce_full_time, announce_score, log_drive, roll_fan_factors,
            score_line, update_dedicated_fans,
        },
    },
    state::{
        moves::{DriveEnd, NextHalf},
        turn::{BallId, MatchResult},
        words::{Ending, Phase, SubPhase},
    },
    table::Table,
};

const fn has_drives(m: &Match) -> bool {
    m.teams.len() == 2
}

pub fn begin(m: &mut Match) -> Flow {
    if has_drives(m) {
        begin_coin_flip(m)
    } else {
        deathbowl::begin(m)
    }
}

pub fn touchdown(m: &mut Match, scorer: PlayerId, ball: BallId) -> Flow {
    if has_drives(m) {
        score_touchdown(m, scorer)
    } else {
        deathbowl::touchdown(m, scorer, ball)
    }
}

pub fn half_over(m: &mut Match) -> Flow {
    if !has_drives(m) {
        return deathbowl::half_over(m);
    }
    match next_half(m)? {
        Some(next) => queue_next_drive(m, DriveEnd::Halftime, Some(next)),
        None => Ok(()),
    }
}

pub fn full_time(m: &mut Match) -> Flow {
    if !has_drives(m) {
        return deathbowl::full_time(m);
    }
    let standings = standings(m)?;
    announce_full_time(m, &standings)?;
    roll_fan_factors(m)?;
    update_dedicated_fans(m, standings.winner)
}

pub fn seat_set_up(m: &mut Match) -> Flow {
    if has_drives(m) {
        return fault("Only a Deathbowl match sets its teams up seat by seat.");
    }
    deathbowl::set_up_next_seat(m)
}

fn score_touchdown(m: &mut Match, scorer: PlayerId) -> Flow {
    let team = m.player(scorer)?.team;
    m.score.add(team, 1);
    if m.active_team.is_some_and(|active| active != team) {
        skip_next_turn(m, team)?;
        let line = format!("{} skip their next turn celebrating!", m.team(team)?.name());
        m.emit(Event::Notification(line))?;
    }
    m.phase = Phase::Touchdown;
    m.sub_phase = Some(SubPhase::Scoring);
    let scoring = PhaseChanged {
        phase: Phase::Touchdown,
        sub_phase: m.sub_phase,
        active_team: None,
    };
    m.emit(Event::PhaseChanged(scoring))?;
    let score = m.score.count(team);
    m.emit(Event::Touchdown(Touchdown {
        team,
        score,
        scorer: Some(scorer),
    }))?;
    announce_touchdown(m, scorer)?;
    celebrate(m, TouchdownCelebration { scoring_team: team })
}

fn celebrate(m: &mut Match, op: TouchdownCelebration) -> Flow {
    if m.is_working() {
        return m.add(move |m| touchdown_celebration(m, op));
    }
    m.when_idle(move |m| m.add(move |m| touchdown_celebration(m, op)));
    Ok(())
}

fn announce_touchdown(m: &mut Match, scorer: PlayerId) -> Flow {
    let (home, away) = m.pair()?;
    let detail = format!(
        "{} scores. {}. Turns left in the half: {} {}, {} {}",
        m.player(scorer)?.name(),
        score_line(m)?,
        m.team(home)?.name(),
        turns_left(m, home),
        m.team(away)?.name(),
        turns_left(m, away),
    );
    let team = m.player(scorer)?.team;
    announce_score(m, team, detail)
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum UpNext {
    Kicks(TeamId),
    RollOff,
}

pub fn end_drive(m: &mut Match, reason: DriveEnd, next: NextHalf) -> Flow {
    if reason == DriveEnd::Touchdown && is_half_exhausted(m) {
        let next = next_half(m)?;
        return queue_next_drive(m, DriveEnd::Halftime, next);
    }
    queue_next_drive(m, reason, Some(UpNext::Kicks(next.kicking_team)))
}

fn queue_next_drive(m: &mut Match, reason: DriveEnd, next: Option<UpNext>) -> Flow {
    let next_kicking_team = match next {
        Some(UpNext::Kicks(team)) => Some(team),
        Some(UpNext::RollOff) | None => None,
    };
    let has_inducements = holds_drive_inducements(m);
    let op = ClearPitch {
        reason,
        next_kicking_team,
        another_drive: next.is_some(),
    };
    m.add(move |m| clear_pitch(m, op))?;
    m.add(ko_recovery)?;
    if next.is_none() {
        return Ok(());
    }
    if has_inducements {
        m.add(pre_drive_inducements)?;
    }
    match next_kicking_team {
        Some(kicking_team) => m.add(move |m| start_next_drive(m, StartNextDrive { kicking_team })),
        None => m.add(extra_time_kickoff),
    }
}

fn next_half(m: &mut Match) -> Flow<Option<UpNext>> {
    let is_undecided = m.result.is_none() && undecided(m)?;
    if m.turn.is_half2 && is_undecided && !m.turn.extra_time {
        return begin_extra_time(m).map(Some);
    }
    if m.turn.is_half2 {
        let penalties = if is_undecided {
            Some(penalty_shootout(m)?)
        } else {
            None
        };
        end_match(m, penalties)?;
        return Ok(None);
    }
    m.turn.is_half2 = true;
    replenish_team_rerolls(m)?;
    seed_turn_counts(m, 0)?;
    announce_break(m, "Halftime")?;
    let (home, away) = m.pair()?;
    let is_home_first = m.turns.first_half_kicking_team == Some(home);
    Ok(Some(UpNext::Kicks(if is_home_first { away } else { home })))
}

fn end_match(m: &mut Match, penalties: Option<Table<TeamId, i32>>) -> Flow {
    m.phase = Phase::GameOver;
    m.active_team = None;
    m.result.get_or_insert(MatchResult {
        reason: Ending::Completed,
        conceding_team: None,
        penalties,
    });
    m.emit(Event::PhaseChanged(PhaseChanged {
        phase: Phase::GameOver,
        sub_phase: None,
        active_team: None,
    }))
}

fn begin_extra_time(m: &mut Match) -> Flow<UpNext> {
    m.turn.extra_time = true;
    seed_turn_counts(m, 0)?;
    announce_break(m, "Extra Time")?;
    Ok(UpNext::RollOff)
}

fn announce_break(m: &mut Match, headline: &str) -> Flow {
    m.phase = Phase::Halftime;
    m.emit(Event::PhaseChanged(PhaseChanged {
        phase: Phase::Halftime,
        sub_phase: None,
        active_team: None,
    }))?;
    let score = score_line(m)?;
    log_drive(m, headline, score.clone())?;
    m.emit(Event::Announce(Announce {
        kind: AnnouncementKind::Halftime,
        headline: headline.into(),
        subtitle: Some(score),
    }))
}

pub fn standings(m: &Match) -> Flow<PairStandings> {
    let (home, away) = m.pair()?;
    let lead = m.score.count(home).saturating_sub(m.score.count(away));
    let penalties = m
        .result
        .as_ref()
        .and_then(|result| result.penalties.clone())
        .filter(|_| lead == 0);
    let shootout = penalties.as_ref().map_or(0, |kicks| {
        kicks.count(home).saturating_sub(kicks.count(away))
    });
    let winner = match lead.saturating_add(shootout).signum() {
        1 => Some(home),
        -1 => Some(away),
        _ => None,
    };
    Ok(PairStandings { winner, penalties })
}
