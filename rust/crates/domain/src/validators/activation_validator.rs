use crate::{
    game::Match,
    state::{player::Player, team::Team, turn::Turn, words::Status},
};

fn can_still_act(player: &Player, turn: &Turn) -> bool {
    (player.is(Status::Active) || player.is(Status::Prone)) && !turn.activated.contains(&player.id)
}

#[must_use]
pub fn can_activate(player: &Player, turn: &Turn) -> bool {
    turn.team == Some(player.team) && can_still_act(player, turn)
}

#[must_use]
pub fn has_available_players(m: &Match, team: &Team) -> bool {
    m.turn.team == Some(team.id)
        && m.squad(team.id)
            .any(|player| player.at.is_some() && can_still_act(player, &m.turn))
}
