use crate::{
    game::Match,
    kickoff::drive_effects::is_confined_to_reserves,
    rules::team_value::is_pending_recruit,
    state::{player::Player, team::Team, words::Status},
};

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
