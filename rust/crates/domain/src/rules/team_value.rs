use crate::{
    game::Match,
    json::Json,
    state::{player::Player, team::Team, words::Status},
};

const REROLL_COST: i32 = 100_000;
const APOTHECARY_COST: i32 = 80_000;
const ASSISTANT_COACH_COST: i32 = 20_000;
const CHEERLEADER_COST: i32 = 20_000;

pub(crate) fn is_pending_recruit(team: &Team, player: &Player) -> bool {
    let entries = team.rest.get("pendingDevelopment").and_then(Json::list).unwrap_or_default();
    entries.iter().any(|entry| {
        let kind = entry.get("kind").and_then(Json::text);
        matches!(kind, Some("raised-dead-recruit" | "journeyman-offer"))
            && entry.get("playerId").and_then(Json::text) == Some(&*player.card.key)
    })
}

fn plays_this_match(team: &Team, player: &Player) -> bool {
    !is_pending_recruit(team, player) && !matches!(player.status, Status::Injured | Status::Dead)
}

#[must_use]
pub fn player_value(player: &Player) -> i32 {
    let added = match player.rest.get("teamValue") {
        Some(Json::Whole(value)) => i32::try_from(*value).unwrap_or(0),
        Some(Json::Null | Json::Flag(_) | Json::Real(_) | Json::Text(_) | Json::List(_) | Json::Record(_)) | None => 0,
    };
    player.card.cost.saturating_add(added)
}

fn staff_team_value(team: &Team) -> i32 {
    let staff = &team.card;
    staff.rerolls * REROLL_COST
        + if staff.apothecary { APOTHECARY_COST } else { 0 }
        + staff.coaches * ASSISTANT_COACH_COST
        + staff.cheerleaders * CHEERLEADER_COST
}

#[must_use]
pub fn match_team_value(m: &Match, team: &Team) -> i32 {
    let players: i32 =
        m.squad(team.id).filter(|player| plays_this_match(team, player)).map(player_value).sum();
    players + staff_team_value(team)
}
