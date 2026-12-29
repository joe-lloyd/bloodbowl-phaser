use crate::{
    game::Match,
    json::Json,
    kickoff::drive_effects::is_confined_to_reserves,
    state::{player::Player, team::Team, words::Status},
};

fn is_pending_recruit(team: &Team, player: &Player) -> bool {
    let pending = team.rest.get("pendingDevelopment").and_then(Json::list).unwrap_or_default();
    pending.iter().any(|entry| {
        let kind = entry.get("kind").and_then(Json::text);
        matches!(kind, Some("raised-dead-recruit" | "journeyman-offer"))
            && entry.get("playerId").and_then(Json::text) == Some(&*player.card.key)
    })
}

const fn is_unavailable(status: Status) -> bool {
    match status {
        Status::Ko | Status::Injured | Status::Dead | Status::Removed => true,
        Status::Active | Status::Prone | Status::Stunned | Status::Reserve => false,
    }
}

#[must_use]
pub fn can_be_set_up(m: &Match, player: &Player, team: Option<&Team>) -> bool {
    !team.is_some_and(|team| is_pending_recruit(team, player))
        && !is_unavailable(player.status)
        && !is_confined_to_reserves(m, player)
}
