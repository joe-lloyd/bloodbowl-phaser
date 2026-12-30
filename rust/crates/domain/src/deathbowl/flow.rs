use alloc::{format, string::String, vec::Vec};

use crate::{
    deathbowl::{
        opening_balls::{place_opening_balls, roll_off},
        placings::{Placing, seat_placings},
        scored_turn::turn_order_from,
        touchdown::{Scored, score_touchdown},
    },
    events::{Event, PhaseChanged},
    game::{Flow, Match, fault},
    ids::{PlayerId, TeamId},
    managers::{
        setup_manager::start_seat_setup,
        turn_manager::{self, seed_turn_counts},
    },
    rules::{
        player_location::{PlayerDestination, move_player_to_box},
        team_rerolls::replenish_team_rerolls,
    },
    service::scoreboard::{announce_line, log_drive},
    skills::reroll_arbiter,
    state::{
        moves::Rotation,
        turn::{BallId, MatchResult},
        words::{Ending, Phase, Status},
    },
};

pub fn begin(m: &mut Match) -> Flow {
    let teams: Vec<TeamId> = m.team_ids().collect();
    m.points
        .get_or_insert_with(|| teams.iter().map(|&team| (team, 0)).collect());
    m.turn.team = Some(roll_off(m, teams)?);
    set_up_next_seat(m)
}

pub fn touchdown(m: &mut Match, scorer: PlayerId, ball: BallId) -> Flow {
    score_touchdown(m, Scored { scorer, ball })
}

pub fn half_over(m: &mut Match) -> Flow {
    if m.turn.is_half2 {
        game_over(m)
    } else {
        half_time(m)
    }
}

pub fn full_time(m: &mut Match) -> Flow {
    let line = format!("FULL TIME — {}", placings_line(m, &seat_placings(m)));
    announce_line(m, line)
}

pub fn set_up_next_seat(m: &mut Match) -> Flow {
    let Some(first) = m.turn.team else {
        return fault("A Deathbowl match rolls off before anyone sets up.");
    };
    let done = m
        .setup
        .as_ref()
        .map_or_default(|setup| setup.confirmed.clone());
    match turn_order_from(m, first)
        .into_iter()
        .find(|team| !done.contains(team))
    {
        Some(next) => start_seat_setup(m, next),
        None => start_half(m, first),
    }
}

fn start_half(m: &mut Match, first: TeamId) -> Flow {
    place_opening_balls(m)?;
    reroll_arbiter::begin_half(m)?;
    let rotation = if m.turn.is_half2 {
        Rotation::CounterClockwise
    } else {
        Rotation::Clockwise
    };
    turn_manager::begin_half(m, first, rotation)
}

fn wake_knocked_out(m: &mut Match) -> Flow {
    for player in m.everyone_ids() {
        if m.player(player)?.is(Status::Ko) {
            move_player_to_box(m, player, PlayerDestination::Reserves)?;
        }
    }
    m.serious_knockouts = None;
    Ok(())
}

fn half_time(m: &mut Match) -> Flow {
    m.turn.is_half2 = true;
    m.reset_drive_state()?;
    wake_knocked_out(m)?;
    replenish_team_rerolls(m)?;
    seed_turn_counts(m, 0)?;
    m.phase = Phase::Halftime;
    m.emit(Event::PhaseChanged(PhaseChanged {
        phase: Phase::Halftime,
        sub_phase: None,
        active_team: None,
    }))?;
    let detail = placings_line(m, &seat_placings(m));
    log_drive(m, "Halftime", detail)?;
    set_up_next_seat(m)
}

fn game_over(m: &mut Match) -> Flow {
    m.phase = Phase::GameOver;
    m.active_team = None;
    m.result.get_or_insert(MatchResult {
        reason: Ending::Completed,
        conceding_team: None,
        penalties: None,
    });
    m.emit(Event::PhaseChanged(PhaseChanged {
        phase: Phase::GameOver,
        sub_phase: None,
        active_team: None,
    }))
}

fn placings_line(m: &Match, rows: &[Placing]) -> String {
    let row = |placing: &Placing| {
        let Placing { tally, place } = placing;
        let name = m.find_team(tally.team).map_or("", |team| team.name());
        format!(
            "{place}. {name} {} pts, {} TD",
            tally.points, tally.touchdowns
        )
    };
    rows.iter().map(row).collect::<Vec<_>>().join("; ")
}
