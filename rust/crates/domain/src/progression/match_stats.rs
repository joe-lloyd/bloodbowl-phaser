use alloc::{format, vec::Vec};

use crate::{
    commands::AwardMvp,
    events::{AwardedTouchdownAssigned, Event, MvpAwarded, PlayerCasualtyInflicted, PlayerMoved, ThrowTeammateLanded},
    game::{Flow, Match, fault},
    ids::{PlayerId, TeamId},
    state::turn::PlayerMatchStats,
};

const MOST_NOMINATED: usize = 6;

fn stats_of(m: &mut Match, player: PlayerId) -> Option<&mut PlayerMatchStats> {
    if !m.stats.players.iter().any(|stats| stats.player == player) {
        let team = m.find(player)?.team;
        m.stats.players.push(PlayerMatchStats::empty(player, team));
    }
    m.stats.players.iter_mut().find(|stats| stats.player == player)
}

fn participate(m: &mut Match, player: PlayerId) {
    if let Some(stats) = stats_of(m, player) {
        stats.participated = true;
    }
}

fn count(m: &mut Match, player: Option<PlayerId>, tally: fn(&mut PlayerMatchStats) -> &mut i32) {
    if let Some(stats) = player.and_then(|player| stats_of(m, player)) {
        let tally = tally(stats);
        *tally = tally.saturating_add(1);
    }
}

fn kick_off(m: &mut Match) {
    let on_pitch: Vec<PlayerId> = m.everyone().filter(|player| player.at.is_some()).map(|player| player.id).collect();
    for player in on_pitch {
        participate(m, player);
    }
}

fn land_team_mate(m: &mut Match, landed: &ThrowTeammateLanded) {
    if landed.safe_landing {
        count(m, Some(landed.thrown), |stats| &mut stats.safe_landings);
        count(m, landed.superb_throw.then_some(landed.thrower), |stats| &mut stats.superb_throws);
    }
}

fn suffer_casualty(m: &mut Match, casualty: &PlayerCasualtyInflicted) {
    count(m, Some(casualty.victim), |stats| &mut stats.injuries_suffered);
    count(m, casualty.causer.filter(|_| casualty.spp_eligible), |stats| &mut stats.casualties);
}

fn run(m: &mut Match, moved: &PlayerMoved) {
    participate(m, moved.player);
    let yards = moved.path.as_ref().map_or(1, |path| i32::try_from(path.len()).unwrap_or(i32::MAX));
    if let Some(stats) = stats_of(m, moved.player).filter(|_| moved.thrown != Some(true)) {
        stats.yards = stats.yards.saturating_add(yards);
    }
}

fn count_ball_play(m: &mut Match, event: &Event) {
    if let Event::PassAttempted(pass) = event {
        count(m, Some(pass.player), |stats| &mut stats.attempts);
    } else if let Event::PassCompleted(pass) = event {
        count(m, Some(pass.player), |stats| &mut stats.completions);
    } else if let Event::ThrowTeammateLanded(landed) = event {
        land_team_mate(m, landed);
    } else if let Event::PassIntercepted(pass) = event {
        count(m, Some(pass.interceptor), |stats| &mut stats.interceptions);
    } else if let Event::Touchdown(touchdown) = event {
        count(m, touchdown.scorer, |stats| &mut stats.touchdowns);
    }
}

fn count_violence(m: &mut Match, event: &Event) {
    if let Event::PlayerCasualtyInflicted(casualty) = event {
        suffer_casualty(m, casualty);
    } else if let Event::PlayerKilled(killed) = event {
        count(m, killed.causer, |stats| &mut stats.kills);
    } else if let Event::BlockDiceRolled(rolled) = event {
        let attacker = (rolled.shown_again != Some(true)).then_some(rolled.attacker);
        count(m, attacker, |stats| &mut stats.blocks);
    }
}

fn count_rewards(m: &mut Match, event: &Event) {
    if let Event::MvpAwarded(awarded) = event {
        count(m, Some(awarded.player), |stats| &mut stats.mvps);
    } else if let Event::AwardedTouchdownAssigned(assigned) = event {
        count(m, Some(assigned.player), |stats| &mut stats.awarded_touchdown_spp);
    }
}

pub fn count_event(m: &mut Match, event: &Event) {
    if matches!(event, Event::KickoffStarted) {
        kick_off(m);
    } else if let Event::PlayerActivated(player) = event {
        participate(m, *player);
    } else if let Event::PlayerMoved(moved) = event {
        run(m, moved);
    } else {
        count_ball_play(m, event);
        count_violence(m, event);
        count_rewards(m, event);
    }
}

#[must_use]
pub fn get_eligible_mvp_players(m: &Match, team: TeamId) -> Vec<PlayerId> {
    let eligible = m.stats.players.iter().filter(|stats| stats.team == team && stats.participated);
    eligible.map(|stats| stats.player).collect()
}

pub fn award_mvp(m: &mut Match, command: &AwardMvp, roll: i32) -> Flow {
    let team = command.team;
    let eligible = get_eligible_mvp_players(m, team);
    let required = eligible.len().min(MOST_NOMINATED);
    let mut unique: Vec<PlayerId> = Vec::new();
    for player in &command.nominated_players {
        if !unique.contains(player) {
            unique.push(*player);
        }
    }
    if unique.len() != required || !unique.iter().all(|player| eligible.contains(player)) {
        return fault(format!("MVP requires {required} unique participating players"));
    }
    let slot = usize::try_from(roll).ok().and_then(|roll| roll.checked_sub(1));
    let Some(&player) = slot.and_then(|slot| unique.get(slot)) else {
        return fault("MVP roll is outside the nominated player slots");
    };
    m.emit(Event::MvpAwarded(MvpAwarded { team, player, roll }))
}

pub fn assign_awarded_touchdown(m: &mut Match, player: PlayerId) -> Flow {
    let Some(team) = stats_of(m, player).map(|stats| stats.team) else {
        return fault("Unknown touchdown recipient");
    };
    m.emit(Event::AwardedTouchdownAssigned(AwardedTouchdownAssigned { team, player }))
}
