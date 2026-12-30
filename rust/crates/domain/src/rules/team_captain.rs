use alloc::{sync::Arc, vec::Vec};

use crate::{
    game::{Flow, Match},
    ids::{PlayerId, TeamId},
    json::Json,
    rules::{
        league_roster::is_league_team,
        raise_dead::{has_roster_rule, templates},
    },
    skill::{Known, Skill},
    state::{
        player::Player,
        team::Team,
        words::{Injury, KeyWord, PlayerKind},
    },
};

#[must_use]
pub fn team_captain<'a>(m: &'a Match, team: &Team) -> Option<&'a Player> {
    m.squad(team.id).find(|player| player.card.captain)
}

fn may_captain(player: &Player) -> bool {
    player
        .card
        .kind
        .is_none_or(|kind| kind == PlayerKind::Roster)
        && !player.has_keyword(KeyWord::BigGuy)
}

fn names_pro(list: Option<&Json>, key: &str) -> bool {
    let entries = list.and_then(Json::list).unwrap_or_default();
    entries
        .iter()
        .any(|entry| entry.get(key).and_then(Json::text) == Some(Skill::Pro.word()))
}

fn has_native_pro(m: &Match, player: &Player) -> bool {
    let is_own = |template: &&Json| {
        template.get("positionName").and_then(Json::text) == Some(&*player.card.position)
    };
    let template = m
        .find_team(player.team)
        .and_then(|team| templates(m, team).find(is_own));
    names_pro(template.and_then(|template| template.get("skills")), "type")
        || names_pro(player.rest.get("advancements"), "name")
}

fn give_armband(m: &mut Match, player: PlayerId) -> Flow {
    let captain = m.player_mut(player)?;
    Arc::make_mut(&mut captain.card).captain = true;
    if !captain.has(Skill::Pro) {
        captain.skills.learn(Known::plain(Skill::Pro));
    }
    Ok(())
}

fn take_armband(m: &mut Match, player: PlayerId) -> Flow {
    let is_pro_himself = has_native_pro(m, m.player(player)?);
    let captain = m.player_mut(player)?;
    Arc::make_mut(&mut captain.card).captain = false;
    while !is_pro_himself && captain.has(Skill::Pro) {
        captain.skills.forget(Skill::Pro);
    }
    Ok(())
}

pub fn appoint_team_captain(m: &mut Match, team: TeamId, chosen: PlayerId) -> Flow {
    for player in m.squad_ids(team) {
        match (m.player(player)?.card.captain, player == chosen) {
            (false, true) => give_armband(m, player)?,
            (true, false) => take_armband(m, player)?,
            (true, true) | (false, false) => {}
        }
    }
    Ok(())
}

fn is_active_league_team(team: &Team) -> bool {
    let has_played = team
        .rest
        .get("firstMatchPlayedAt")
        .is_some_and(|played| *played != Json::Null);
    has_played && is_league_team(team)
}

#[must_use]
pub fn captain_vacancy_candidates<'a>(m: &'a Match, team: &Team) -> Vec<&'a Player> {
    let is_vacant = is_active_league_team(team)
        && has_roster_rule(m, team, "Team Captain")
        && team_captain(m, team).is_none();
    if !is_vacant {
        return Vec::new();
    }
    m.squad(team.id)
        .filter(|player| may_captain(player) && !player.injuries.contains(&Injury::Dead))
        .collect()
}
