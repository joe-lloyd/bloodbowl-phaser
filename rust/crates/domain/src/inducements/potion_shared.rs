use alloc::string::String;

use crate::{
    events::Event,
    game::{Flow, Match},
    ids::PlayerId,
    inducements::{
        match_inducements::{grant_skill, grant_stat},
        potion_tables::StatChange,
    },
    rules::player_location::{PlayerDestination, move_player_to_box},
    skill::Skill,
    state::{
        inducements::StatGrant,
        player::Player,
        words::{Injury, Status},
    },
};

fn heal_last_casualty(player: &mut Player) {
    let last = player
        .injuries
        .iter()
        .rposition(|injury| matches!(injury, Injury::BadlyHurt | Injury::MissNextGame));
    if let Some(place) = last {
        player.injuries.remove(place);
    }
}

pub fn return_to_play(m: &mut Match, player: PlayerId) -> Flow {
    let patient = m.player_mut(player)?;
    match patient.status {
        Status::Injured => heal_last_casualty(patient),
        Status::Ko => {}
        Status::Active
        | Status::Prone
        | Status::Stunned
        | Status::Dead
        | Status::Reserve
        | Status::Removed => {
            return Ok(());
        }
    }
    move_player_to_box(m, player, PlayerDestination::Reserves)
}

pub fn kill_player(m: &mut Match, player: PlayerId) -> Flow {
    let victim = m.player_mut(player)?;
    if victim.is(Status::Injured) {
        heal_last_casualty(victim);
    }
    victim.injuries.push(Injury::Dead);
    move_player_to_box(m, player, PlayerDestination::Dead)
}

pub fn grant_skills(m: &mut Match, player: PlayerId, skills: &[Skill]) -> Flow {
    for &skill in skills {
        grant_skill(m, player, skill)?;
    }
    Ok(())
}

pub fn grant_stats(m: &mut Match, player: PlayerId, changes: &[StatChange]) -> Flow {
    changes.iter().try_for_each(|&(stat, delta)| {
        grant_stat(
            m,
            StatGrant {
                player,
                stat,
                delta,
            },
        )
    })
}

pub fn log_potion(m: &mut Match, text: String) -> Flow {
    m.emit(Event::GameLog(text))
}
