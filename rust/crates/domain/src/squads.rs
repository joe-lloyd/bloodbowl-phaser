use alloc::{format, sync::Arc, vec::Vec};

use crate::{
    game::Library,
    ids::{PlayerId, TeamId},
    json::Json,
    state::{player::Player, team::Team},
    wire::{Names, Read, Wire as _},
};

pub(crate) struct Squads {
    pub(crate) names: Names,
    pub(crate) teams: Vec<Team>,
    pub(crate) players: Vec<Player>,
}

pub(crate) fn list_at<'a>(json: &'a Json, key: &str) -> Read<&'a [Json]> {
    json.get(key)
        .and_then(Json::list)
        .ok_or_else(|| format!("there is no list of {key}"))
}

fn key_of(json: &Json) -> Read<Arc<str>> {
    json.get("id")
        .and_then(Json::text)
        .map(Arc::from)
        .ok_or_else(|| "a team or player has no id".into())
}

fn names_in(teams: &[Json], library: &Library) -> Read<Names> {
    let mut names = Names {
        book: Arc::clone(&library.book),
        ..Names::default()
    };
    for team in teams {
        names.teams.push(key_of(team)?);
        for player in list_at(team, "players")? {
            names.players.push(key_of(player)?);
        }
    }
    Ok(names)
}

pub(crate) fn squads(saved: &[Json], library: &Library) -> Read<Squads> {
    let names = names_in(saved, library)?;
    let mut teams = Vec::new();
    let mut players = Vec::new();
    for (seat, json) in saved.iter().enumerate() {
        let id = TeamId::at(seat).ok_or("too many teams")?;
        let mut team = Team::from_json(json, id, &names)?;
        for player in list_at(json, "players")? {
            let id = PlayerId::at(players.len()).ok_or("too many players")?;
            players.push(Player {
                id,
                ..Player::from_json(player, &names)?
            });
            team.players.push(id);
        }
        teams.push(team);
    }
    Ok(Squads {
        names,
        teams,
        players,
    })
}
