use alloc::{borrow::ToOwned as _, format, string::String, sync::Arc, vec::Vec};

use crate::{
    events::Event,
    game::{Flow, Match, fault},
    ids::{PlayerId, TeamId},
    json::{Json, Record},
    skill::Skill,
    state::{
        player::Player,
        team::Team,
        words::{KeyWord, PlayerKind, Status},
    },
    wire::Wire as _,
};

const STRONGEST_RAISED: i8 = 4;

fn listed<'a>(json: Option<&'a Json>, key: &str) -> impl Iterator<Item = &'a Json> {
    json.and_then(|json| json.get(key))
        .and_then(Json::list)
        .into_iter()
        .flatten()
}

fn does_list(json: Option<&Json>, key: &str, word: &str) -> bool {
    listed(json, key).any(|item| item.text() == Some(word))
}

#[must_use]
pub fn has_roster_rule(m: &Match, team: &Team, rule: &str) -> bool {
    does_list(
        m.library.rosters.get(&*team.card.roster),
        "specialRules",
        rule,
    )
}

pub(crate) fn templates<'a>(m: &'a Match, team: &Team) -> impl Iterator<Item = &'a Json> {
    listed(m.library.rosters.get(&*team.card.roster), "playerTemplates")
}

fn club_ids(club: &Json) -> impl Iterator<Item = &str> {
    let squads = club
        .get("squads")
        .and_then(Json::record)
        .into_iter()
        .flat_map(Record::values);
    let squads = squads.filter_map(Json::list).flatten();
    listed(Some(club), "matchHome")
        .chain(squads)
        .filter_map(Json::text)
}

fn past_ids(team: &Team) -> impl Iterator<Item = &str> {
    let past = |key| {
        team.rest
            .get(key)
            .and_then(Json::list)
            .into_iter()
            .flatten()
    };
    let departed = past("departed").filter_map(|entry| entry.get("player")?.get("id")?.text());
    let played = past("playedGames").flat_map(|game| listed(Some(game), "players"));
    departed.chain(played.filter_map(|line| line.get("playerId")?.text()))
}

fn unique_player_id(m: &Match, team: &Team, preferred: String) -> String {
    let mut taken: Vec<&str> = m.squad(team.id).map(|player| &*player.card.key).collect();
    taken.extend(team.card.club.iter().flat_map(club_ids));
    taken.extend(past_ids(team));
    let is_free = |id: &String| !taken.contains(&id.as_str());
    if is_free(&preferred) {
        return preferred;
    }
    (2..=i32::MAX)
        .map(|serial| format!("{preferred}-{serial}"))
        .find(is_free)
        .unwrap_or(preferred)
}

fn player_record(template: &Json, facts: Vec<(&str, Json)>) -> Record {
    let mut record = template.record().cloned().unwrap_or_default();
    record.remove("maxAllowed");
    let fresh = [
        (
            "baseStats",
            template.get("stats").cloned().unwrap_or(Json::Null),
        ),
        ("spp", Json::Whole(0)),
        ("level", Json::Whole(0)),
        ("advancements", Json::List(Vec::new())),
        ("characteristicAdvances", Json::Record(Record::new())),
        ("status", Json::Text(Status::Reserve.word().to_owned())),
        ("injuries", Json::List(Vec::new())),
        ("hasActed", Json::Flag(false)),
        ("teamValue", Json::Whole(0)),
    ];
    record.extend(
        fresh
            .into_iter()
            .chain(facts)
            .map(|(key, value)| (key.to_owned(), value)),
    );
    record
}

pub(crate) struct Recruit {
    pub(crate) key: String,
    pub(crate) name: String,
    pub(crate) number: i32,
    pub(crate) kind: PlayerKind,
}

pub(crate) fn lineman_template<'a>(m: &'a Match, team: &Team) -> Option<&'a Json> {
    templates(m, team)
        .find(|template| does_list(Some(template), "keywords", KeyWord::Lineman.word()))
}

pub(crate) fn sign(m: &mut Match, team: TeamId, recruit: Recruit) -> Flow<Option<PlayerId>> {
    let held = m.team(team)?;
    let Some(template) = lineman_template(m, held) else {
        return Ok(None);
    };
    let key = unique_player_id(m, held, recruit.key);
    let facts = Vec::from([
        ("id", Json::Text(key.clone())),
        ("playerName", Json::Text(recruit.name)),
        ("number", Json::Whole(i64::from(recruit.number))),
        ("teamId", Json::Text((*held.card.key).to_owned())),
        ("playerKind", Json::Text(recruit.kind.word().to_owned())),
    ]);
    let record = player_record(template, facts);
    let mut names = m.names();
    names.players.push(Arc::from(key));
    let player = Player::from_json(&Json::Record(record), &names).or_else(fault)?;
    let id = player.id;
    m.players.push(player);
    m.team_mut(team)?.players.push(id);
    Ok(Some(id))
}

pub(crate) fn add_reserve_lineman(m: &mut Match, team: TeamId) -> Flow<Option<PlayerId>> {
    let held = m.team(team)?;
    let Some(template) = lineman_template(m, held) else {
        return Ok(None);
    };
    let position = template
        .get("positionName")
        .and_then(Json::text)
        .unwrap_or_default();
    let number = m
        .squad(team)
        .map(|player| player.card.number)
        .max()
        .unwrap_or(0)
        .max(0)
        .saturating_add(1);
    let recruit = Recruit {
        key: format!("{}-player-{number}", held.card.key),
        name: format!("{position} #{number}"),
        number,
        kind: PlayerKind::Roster,
    };
    sign(m, team, recruit)
}

pub fn raise_dead(m: &mut Match, victim: PlayerId) -> Flow {
    let dead = m.player(victim)?;
    if dead.stats.st > STRONGEST_RAISED || dead.has(Skill::Stunty) {
        return Ok(());
    }
    let is_master =
        |team: &&Team| team.id != dead.team && has_roster_rule(m, team, "Masters of Undeath");
    let Some((team, name)) = m
        .teams
        .iter()
        .find(is_master)
        .map(|team| (team.id, Arc::clone(&team.card.name)))
    else {
        return Ok(());
    };
    if m.raised_dead
        .as_ref()
        .is_some_and(|raised| raised.has(team))
    {
        return Ok(());
    }
    let Some(raised) = add_reserve_lineman(m, team)? else {
        return Ok(());
    };
    m.raised_dead.get_or_insert_default().set(team, raised);
    let text = format!(
        "Masters of Undeath: {name} raises {} in Reserves!",
        m.player(raised)?.name()
    );
    m.emit(Event::Notification(text))?;
    m.emit(Event::RefreshBoard)
}
