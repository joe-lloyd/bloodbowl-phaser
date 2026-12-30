use alloc::{borrow::ToOwned, string::String, vec::Vec};

use crate::{
    json::{Json, Record},
    state::words::{Injury, KeyWord, MatchType, PlayerKind},
    variants::Format,
};

const ROSTER_SLOTS: i64 = 11;
const MAX_NON_LINEMEN: usize = 4;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Stakes {
    Friendly,
    Competition,
}

fn id_of(player: &Json) -> Option<&str> {
    player.get("id").and_then(Json::text)
}

fn does_list(player: &Json, key: &str, word: &str) -> bool {
    player
        .get(key)
        .and_then(Json::list)
        .is_some_and(|items| items.iter().any(|item| item.text() == Some(word)))
}

fn players_of(team: &Record) -> &[Json] {
    team.get("players").and_then(Json::list).unwrap_or_default()
}

fn is_league_mode(team: &Record) -> bool {
    let mode = team.get("advancementMode").and_then(Json::text);
    matches!(mode, Some("advanced-league" | "sevens-skill-selection"))
}

fn club_players(team: &Record) -> Vec<&Json> {
    let does_bury = is_league_mode(team);
    let is_journeyman = |player: &Json| {
        player.get("playerKind").and_then(Json::text) == Some(PlayerKind::Journeyman.word())
    };
    let is_dead = |player: &Json| does_bury && does_list(player, "injuries", Injury::Dead.word());
    players_of(team)
        .iter()
        .filter(|player| !is_journeyman(player) && !is_dead(player))
        .collect()
}

fn within_positional_limit(players: Vec<&Json>) -> Vec<&Json> {
    let mut positionals = 0_usize;
    let mut kept = Vec::new();
    for player in players {
        let is_lineman = does_list(player, "keywords", KeyWord::Lineman.word());
        if is_lineman || positionals < MAX_NON_LINEMEN {
            positionals = positionals.saturating_add(usize::from(!is_lineman));
            kept.push(player);
        }
    }
    kept
}

fn wears_a_shirt(player: &Json) -> bool {
    matches!(player.get("number"), Some(Json::Whole(number)) if *number <= ROSTER_SLOTS)
}

fn default_squad(team: &Record) -> Vec<&str> {
    let mut shirts = club_players(team);
    shirts.retain(|player| wears_a_shirt(player));
    let is_computer = team.get("computerCoached") == Some(&Json::Flag(true));
    let squad = if is_computer {
        within_positional_limit(shirts)
    } else {
        shirts
    };
    squad.into_iter().filter_map(id_of).collect()
}

fn squad_ids(team: &Record, game_type: MatchType) -> Vec<&str> {
    let squads = team.get("club").and_then(|club| club.get("squads"));
    let squad = |game_type: MatchType| {
        squads
            .and_then(|squads| squads.get(game_type.word()))
            .and_then(Json::list)
    };
    match squad(game_type).or_else(|| squad(MatchType::Sevens)) {
        Some(chosen) => chosen.iter().filter_map(Json::text).collect(),
        None => default_squad(team),
    }
}

fn stays_home(team: &Record, game_type: MatchType) -> Vec<String> {
    let squad = squad_ids(team, game_type);
    let ids = club_players(team).into_iter().filter_map(id_of);
    ids.filter(|id| !squad.contains(id))
        .map(ToOwned::to_owned)
        .collect()
}

fn missing_next_game(team: &Record, home: &[String]) -> Vec<String> {
    let is_missing = |player: &&Json| does_list(player, "injuries", Injury::MissNextGame.word());
    let ids = players_of(team)
        .iter()
        .filter(is_missing)
        .filter_map(id_of)
        .map(ToOwned::to_owned);
    ids.filter(|id| home.contains(id)).collect()
}

fn list_of(ids: Vec<String>) -> Json {
    Json::List(ids.into_iter().map(Json::Text).collect())
}

fn leave_banned_staff_home(team: &mut Record, format: &Format) {
    let staff = format.rules.staff;
    let rules = [
        (staff.has_apothecary, "apothecary", Json::Flag(false)),
        (staff.has_assistant_coaches, "coaches", Json::Whole(0)),
        (staff.has_cheerleaders, "cheerleaders", Json::Whole(0)),
    ];
    for (_, key, nobody) in rules.into_iter().filter(|(is_allowed, _, _)| !is_allowed) {
        team.insert(key.to_owned(), nobody);
    }
}

#[must_use]
pub fn prepare_club_squad(team: &Json, format: &Format, stakes: Stakes) -> Json {
    let mut team = team.record().cloned().unwrap_or_default();
    let Some(mut club) = team.get("club").and_then(Json::record).cloned() else {
        return Json::Record(team);
    };
    let home = stays_home(&team, format.game_type);
    let served = if stakes == Stakes::Competition {
        missing_next_game(&team, &home)
    } else {
        Vec::new()
    };
    let goes =
        |player: &&Json| id_of(player).is_none_or(|id| !home.iter().any(|stays| stays == id));
    let squad: Vec<Json> = players_of(&team).iter().filter(goes).cloned().collect();
    let numbered: Vec<String> = squad
        .iter()
        .filter_map(id_of)
        .map(ToOwned::to_owned)
        .collect();
    club.insert("matchHome".to_owned(), list_of(home));
    if !served.is_empty() {
        club.insert("matchServed".to_owned(), list_of(served));
    }
    club.insert("matchSquad".to_owned(), list_of(numbered));
    team.insert("club".to_owned(), Json::Record(club));
    team.insert("players".to_owned(), Json::List(squad));
    leave_banned_staff_home(&mut team, format);
    Json::Record(team)
}
