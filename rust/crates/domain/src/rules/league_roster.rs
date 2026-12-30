use alloc::format;

use crate::{
    game::{Flow, Match},
    ids::{PlayerId, TeamId},
    json::Json,
    rules::{
        player_location::{PlayerDestination, move_player_to_box_quietly},
        raise_dead::{Recruit, sign},
        team_value::is_pending_recruit,
    },
    skill::{Known, Skill},
    state::{
        player::Player,
        team::Team,
        words::{Injury, PlayerKind, Status},
    },
};

const JOURNEYMEN_FILL_TO: usize = 7;
const JOURNEYMAN_LONER: &str = "5+";

#[must_use]
pub fn is_league_team(team: &Team) -> bool {
    matches!(
        team.card.advancement_mode.as_deref(),
        Some("advanced-league" | "sevens-skill-selection")
    )
}

pub(crate) fn ready_team(m: &mut Match, team: TeamId) -> Flow {
    for player in m.squad_ids(team) {
        move_player_to_box_quietly(m, player, PlayerDestination::Reserves)?;
        m.player_mut(player)?.has_acted = false;
    }
    if !is_league_team(m.team(team)?) {
        return Ok(());
    }
    for player in m.squad_ids(team) {
        sit_out_injured(m, player)?;
    }
    if m.pays_winnings {
        take_on_journeymen(m, team)
    } else {
        Ok(())
    }
}

fn sit_out_injured(m: &mut Match, player: PlayerId) -> Flow {
    let does_serve = m.is_competition;
    let injuries = &mut m.player_mut(player)?.injuries;
    if injuries.contains(&Injury::Dead) {
        return move_player_to_box_quietly(m, player, PlayerDestination::Dead);
    }
    if !does_serve || !injuries.contains(&Injury::MissNextGame) {
        return Ok(());
    }
    injuries.retain(|injury| *injury != Injury::MissNextGame);
    move_player_to_box_quietly(m, player, PlayerDestination::Casualty)
}

fn next_free_number(m: &Match, team: TeamId) -> i32 {
    let is_free = |number: &i32| m.squad(team).all(|player| player.card.number != *number);
    (1..=i32::MAX).find(is_free).unwrap_or(i32::MAX)
}

fn take_on_journeymen(m: &mut Match, team: TeamId) -> Flow {
    let held = m.team(team)?;
    let is_available =
        |player: &&Player| player.is(Status::Reserve) && !is_pending_recruit(held, player);
    let available = m.squad(team).filter(is_available).count();
    for _ in available..JOURNEYMEN_FILL_TO {
        add_journeyman(m, team)?;
    }
    Ok(())
}

fn add_journeyman(m: &mut Match, team: TeamId) -> Flow {
    let number = next_free_number(m, team);
    let recruit = Recruit {
        key: format!("{}-journeyman-{number}", m.team(team)?.card.key),
        name: format!("Journeyman #{number}"),
        number,
        kind: PlayerKind::Journeyman,
    };
    if let Some(journeyman) = sign(m, team, recruit)? {
        let skills = &mut m.player_mut(journeyman)?.skills;
        skills.forget(Skill::Loner);
        skills.learn(Known {
            parameter: Some(Json::Text(JOURNEYMAN_LONER.into())),
            ..Known::plain(Skill::Loner)
        });
    }
    Ok(())
}
