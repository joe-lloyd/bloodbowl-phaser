use alloc::{format, vec::Vec};

use crate::{
    events::{CasualtyCause, Event},
    game::{Flow, Match},
    ids::PlayerId,
    kickoff::{
        drive_hazards::rats_can_strike,
        kickoff_dice::{Draw, draw_players},
    },
    operations::{
        armour_operation::{Armour, armour},
        knock_down::{bounce_if_ball_under, knock_down_player},
    },
    state::words::{Status, Weather},
};

fn fall_over(m: &mut Match, player: PlayerId, reason: &str) -> Flow<bool> {
    let notice = format!("{} falls over: {reason}", m.player(player)?.name());
    m.emit(Event::Notification(notice))?;
    knock_down_player(m, player)?;
    let is_carrier = bounce_if_ball_under(m, player)?;
    let fall = Armour {
        player,
        caused_by: None,
        fall: None,
        cause: CasualtyCause::Special,
        armour_modifier: 0,
    };
    m.run_to_rest(move |m| armour(m, fall))?;
    Ok(is_carrier)
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct SwarmOfRats {
    pub player: PlayerId,
}

pub fn swarm_of_rats(m: &mut Match, op: SwarmOfRats) -> Flow {
    let SwarmOfRats { player } = op;
    let Some(victim) = m.find(player).filter(|player| rats_can_strike(m, player)) else {
        return Ok(());
    };
    let reason = format!("Swarm of Rats: D6 for {}, a 1 Falls Over", victim.name());
    let team = victim.team;
    if m.roll_d6(&reason, Some(team))? == 1 && fall_over(m, player, "Swarm of Rats")? {
        m.trigger_turnover("Swarm of Rats")?;
    }
    Ok(())
}

fn standing_on_pitch(m: &Match) -> Vec<PlayerId> {
    m.everyone()
        .filter(|player| player.at.is_some() && player.is(Status::Active))
        .map(|player| player.id)
        .collect()
}

fn random_standing(m: &mut Match, standing: &[PlayerId]) -> Flow<Option<PlayerId>> {
    let draw = Draw {
        reason: format!("{}: D16 picks the player", m.weather),
        team: None,
        pool: standing.to_vec(),
        count: 1,
    };
    let picks = draw_players(m, &[draw])?;
    Ok(picks.into_iter().flatten().next())
}

fn stormy_night(m: &mut Match, standing: &[PlayerId]) -> Flow {
    if m.roll_d6("A Stormy Night: D6, a 1 knocks a random player over", None)? != 1 {
        return Ok(());
    }
    if let Some(victim) = random_standing(m, standing)? {
        fall_over(m, victim, "A Stormy Night")?;
    }
    Ok(())
}

fn unbearable_stench(m: &mut Match, standing: &[PlayerId]) -> Flow {
    let Some(victim) = random_standing(m, standing)? else {
        return Ok(());
    };
    m.player_mut(victim)?.status = Status::Prone;
    m.emit_status(victim)?;
    bounce_if_ball_under(m, victim)?;
    Ok(())
}

pub fn weather_turn_end(m: &mut Match) -> Flow {
    let standing = standing_on_pitch(m);
    if standing.is_empty() {
        return Ok(());
    }
    if m.weather == Weather::AStormyNight {
        return stormy_night(m, &standing);
    }
    if m.weather == Weather::UnbearableStench {
        unbearable_stench(m, &standing)
    } else {
        Ok(())
    }
}
