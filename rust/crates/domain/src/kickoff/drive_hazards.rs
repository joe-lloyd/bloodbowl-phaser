use alloc::{format, vec::Vec};

use crate::{
    game::{Flow, Match},
    ids::PlayerId,
    kickoff::{drive_effects::has_drive_condition, kickoff_shoves::next_to_wall},
    rules::player_location::PlayerDestination,
    state::{
        player::Player,
        words::{DriveCondition, Status, Weather},
    },
};

pub fn knocked_out_box(m: &mut Match, player: PlayerId) -> Flow<PlayerDestination> {
    if !has_drive_condition(m, DriveCondition::RoundOnUs) {
        return Ok(PlayerDestination::Ko);
    }
    let patient = m.player(player)?;
    let reason = format!(
        "This Round Is on Us!: D6 for {}, 4+ goes to the Reserves",
        patient.name()
    );
    let team = patient.team;
    let roll = m.roll_d6(&reason, Some(team))?;
    Ok(if roll >= 4 {
        PlayerDestination::Reserves
    } else {
        PlayerDestination::Ko
    })
}

#[must_use]
pub fn rats_can_strike(m: &Match, player: &Player) -> bool {
    has_drive_condition(m, DriveCondition::SwarmOfRats)
        && player.is(Status::Active)
        && player.at.is_some_and(|at| next_to_wall(&m.format, at))
}

#[must_use]
pub const fn weather_acts_at_turn_end(m: &Match) -> bool {
    matches!(m.weather, Weather::AStormyNight | Weather::UnbearableStench)
}

pub fn heatwave_casualties(m: &mut Match, players: &[PlayerId]) -> Flow<Vec<PlayerId>> {
    let mut casualties = Vec::new();
    for &id in players {
        let player = m.player(id)?;
        if player.at.is_none() {
            continue;
        }
        let reason = format!(
            "Underground Heatwave: D6 for {}, a 1 misses the next drive",
            player.name()
        );
        let team = player.team;
        if m.roll_d6(&reason, Some(team))? == 1 {
            casualties.push(id);
        }
    }
    Ok(casualties)
}
