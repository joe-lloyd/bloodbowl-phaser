use alloc::{format, string::String, sync::Arc};

use crate::{
    events::{Announce, AnnouncementKind, Event, LogEntry, LogEntryCategory},
    game::{Flow, Match},
    ids::TeamId,
    state::{turn::MatchResult, words::Ending},
    table::Table,
};

const LEAST_DEDICATED_FANS: i32 = 1;
const MOST_DEDICATED_FANS: i32 = 5;

#[derive(Clone, Debug, PartialEq)]
pub struct PairStandings {
    pub winner: Option<TeamId>,
    pub penalties: Option<Table<TeamId, i32>>,
}

pub(crate) fn announce_score(m: &mut Match, team: TeamId, detail: String) -> Flow {
    m.emit(Event::Announce(Announce {
        kind: AnnouncementKind::Touchdown,
        headline: "Touchdown!".into(),
        subtitle: Some(detail.clone()),
    }))?;
    m.emit(Event::LogEntry(LogEntry {
        category: LogEntryCategory::Score,
        headline: "TOUCHDOWN!".into(),
        detail: Some(detail),
        roll: None,
        team: Some(team),
    }))
}

pub(crate) fn log_drive(m: &mut Match, headline: impl Into<String>, detail: String) -> Flow {
    m.emit(Event::LogEntry(LogEntry {
        category: LogEntryCategory::Drive,
        headline: headline.into(),
        detail: Some(detail),
        roll: None,
        team: None,
    }))
}

pub(crate) fn score_line(m: &Match) -> Flow<String> {
    let (home, away) = m.pair()?;
    let (home_score, away_score) = (m.score.count(home), m.score.count(away));
    Ok(format!("{} {home_score} : {away_score} {}", m.team(home)?.name(), m.team(away)?.name()))
}

fn is_given_up(result: &MatchResult) -> bool {
    matches!(result.reason, Ending::Concession | Ending::Forfeit)
}

fn conceded_outcome(m: &Match, result: &MatchResult) -> String {
    let verb = if result.reason == Ending::Concession { "conceded" } else { "forfeited" };
    let conceding = result.conceding_team.and_then(|team| m.find_team(team));
    conceding.map_or_else(|| format!("Match {verb}"), |team| format!("{} {verb}", team.name()))
}

fn full_time_outcome(m: &Match, standings: &PairStandings) -> String {
    if let Some(result) = m.result.as_ref().filter(|result| is_given_up(result)) {
        return conceded_outcome(m, result);
    }
    let Some(winner) = standings.winner.and_then(|winner| m.find_team(winner)) else {
        return "draw".into();
    };
    let Some(penalties) = &standings.penalties else {
        return format!("{} win", winner.name());
    };
    let most = penalties.iter().map(|(_, kicks)| *kicks).max().unwrap_or(0);
    let least = penalties.iter().map(|(_, kicks)| *kicks).min().unwrap_or(0);
    format!("{} win on Penalties, {most}–{least}", winner.name())
}

pub(crate) fn announce_line(m: &mut Match, line: String) -> Flow {
    m.emit(Event::Notification(line.clone()))?;
    m.emit(Event::GameLog(line))
}

pub fn announce_full_time(m: &mut Match, standings: &PairStandings) -> Flow {
    let line = format!("FULL TIME — {} ({})", score_line(m)?, full_time_outcome(m, standings));
    announce_line(m, line)
}

fn is_league_team(m: &Match, team: TeamId) -> bool {
    m.find_team(team).is_some_and(|team| {
        matches!(team.card.advancement_mode.as_deref(), Some("advanced-league" | "sevens-skill-selection"))
    })
}

pub fn roll_fan_factors(m: &mut Match) -> Flow {
    let has_league_team = m.team_ids().any(|team| is_league_team(m, team));
    if !m.pays_winnings || m.fan_factors.is_some() || !has_league_team {
        return Ok(());
    }
    let mut fan_factors = Table::default();
    for team in m.team_ids() {
        let reason = format!("Fan Factor ({})", m.team(team)?.name());
        let d3 = m.roll_d3(&reason, Some(team))?;
        fan_factors.set(team, m.team(team)?.card.dedicated_fans.saturating_add(d3));
    }
    m.fan_factors = Some(fan_factors);
    Ok(())
}

fn change_of_fans(m: &mut Match, team: TeamId, winner: Option<TeamId>) -> Flow<i32> {
    let Some(winner) = winner else {
        return Ok(0);
    };
    let fans = m.team(team)?.card.dedicated_fans;
    let reason = format!("Dedicated Fans ({})", m.team(team)?.name());
    let roll = m.roll_d6(&reason, Some(team))?;
    Ok(if winner == team { i32::from(roll >= fans) } else { -i32::from(roll < fans) })
}

pub fn update_dedicated_fans(m: &mut Match, winner: Option<TeamId>) -> Flow {
    for team in m.team_ids() {
        if !is_league_team(m, team) {
            continue;
        }
        let change = change_of_fans(m, team, winner)?;
        let card = Arc::make_mut(&mut m.team_mut(team)?.card);
        card.dedicated_fans =
            card.dedicated_fans.saturating_add(change).clamp(LEAST_DEDICATED_FANS, MOST_DEDICATED_FANS);
    }
    Ok(())
}
