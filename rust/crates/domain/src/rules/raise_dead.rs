use alloc::{borrow::ToOwned as _, format, string::String, sync::Arc, vec::Vec};

use crate::{
    events::Event,
    game::{Flow, Match, fault},
    ids::{PlayerId, TeamId},
    json::{Json, Record},
    skill::Skill,
    state::{player::Player, team::Team, words::Status},
    wire::Wire as _,
};

const STRONGEST_RAISED: i8 = 4;

fn listed<'a>(json: Option<&'a Json>, key: &str) -> impl Iterator<Item = &'a Json> {
    json.and_then(|json| json.get(key)).and_then(Json::list).into_iter().flatten()
}

fn does_list(json: Option<&Json>, key: &str, word: &str) -> bool {
    listed(json, key).any(|item| item.text() == Some(word))
}

#[must_use]
#[must_use]
pub fn has_roster_rule(m: &Match, team: &Team, rule: &str) -> bool {
    does_list(m.library.rosters.get(&*team.card.roster), "specialRules", rule)
}

pub(crate) fn templates<'a>(m: &'a Match, team: &Team) -> impl Iterator<Item = &'a Json> {
    listed(m.library.rosters.get(&*team.card.roster), "playerTemplates")
}

fn club_ids(club: &Json) -> impl Iterator<Item = &str> {
    let squads = club.get("squads").and_then(Json::record).into_iter().flat_map(Record::values);
    let squads = squads.filter_map(Json::list).flatten();
    listed(Some(club), "matchHome").chain(squads).filter_map(Json::text)
}

fn past_ids(team: &Team) -> impl Iterator<Item = &str> {
    let past = |key| team.rest.get(key).and_then(Json::list).into_iter().flatten();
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
    (2..=i32::MAX).map(|serial| format!("{preferred}-{serial}")).find(is_free).unwrap_or(preferred)
}

struct Lineman<'a> {
    template: &'a Json,
    key: String,
    team: Arc<str>,
    number: i32,
}

fn player_record(lineman: Lineman) -> Record {
    let Lineman { template, key, team, number } = lineman;
    let mut record = template.record().cloned().unwrap_or_default();
    let position = template.get("positionName").and_then(Json::text).unwrap_or_default();
    let stats = template.get("stats").cloned().unwrap_or(Json::Null);
    record.remove("maxAllowed");
    let whole = |value: i32| Json::Whole(i64::from(value));
    let facts = [
        ("id", Json::Text(key)),
        ("playerName", Json::Text(format!("{position} #{number}"))),
        ("number", whole(number)),
        ("teamId", Json::Text((*team).to_owned())),
        ("baseStats", stats),
        ("spp", whole(0)),
        ("level", whole(0)),
        ("playerKind", Json::Text("roster".to_owned())),
        ("advancements", Json::List(Vec::new())),
        ("characteristicAdvances", Json::Record(Record::new())),
        ("status", Json::Text(Status::Reserve.word().to_owned())),
        ("injuries", Json::List(Vec::new())),
        ("hasActed", Json::Flag(false)),
        ("teamValue", whole(0)),
    ];
    record.extend(facts.into_iter().map(|(key, value)| (key.to_owned(), value)));
    record
}

pub fn add_reserve_lineman(m: &mut Match, team: TeamId) -> Flow<Option<PlayerId>> {
    let held = m.team(team)?;
    let Some(template) = templates(m, held).find(|template| does_list(Some(template), "keywords", "Lineman")) else {
        return Ok(None);
    };
    let number = m.squad(team).map(|player| player.card.number).max().unwrap_or(0).max(0).saturating_add(1);
    let key = unique_player_id(m, held, format!("{}-player-{number}", held.card.key));
    let record = player_record(Lineman { template, key: key.clone(), team: Arc::clone(&held.card.key), number });
    let mut names = m.names();
    names.players.push(Arc::from(key));
    let player = Player::from_json(&Json::Record(record), &names).or_else(fault)?;
    let id = player.id;
    m.players.push(player);
    m.team_mut(team)?.players.push(id);
    Ok(Some(id))
}

pub fn raise_dead(m: &mut Match, victim: PlayerId) -> Flow {
    let dead = m.player(victim)?;
    if dead.stats.st > STRONGEST_RAISED || dead.has(Skill::Stunty) {
        return Ok(());
    }
    let is_master = |team: &&Team| team.id != dead.team && has_roster_rule(m, team, "Masters of Undeath");
    let Some((team, name)) = m.teams.iter().find(is_master).map(|team| (team.id, Arc::clone(&team.card.name))) else {
        return Ok(());
    };
    if m.raised_dead.as_ref().is_some_and(|raised| raised.has(team)) {
        return Ok(());
    }
    let Some(raised) = add_reserve_lineman(m, team)? else {
        return Ok(());
    };
    m.raised_dead.get_or_insert_default().set(team, raised);
    let text = format!("Masters of Undeath: {name} raises {} in Reserves!", m.player(raised)?.name());
    m.emit(Event::Notification(text))?;
    m.emit(Event::RefreshBoard)
}
