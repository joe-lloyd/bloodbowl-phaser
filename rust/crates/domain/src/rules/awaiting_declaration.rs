use crate::{game::Match, ids::PlayerId, state::turn::Active};

fn active_as(m: &Match, player: PlayerId) -> Option<&Active> {
    m.active.as_ref().filter(|active| active.player == player)
}

#[must_use]
pub fn must_redeclare(m: &Match, player: PlayerId) -> bool {
    active_as(m, player).is_some_and(|active| active.squig_rage_settled == Some(true) && active.action.is_none())
}

#[must_use]
pub fn awaiting_declaration(m: &Match, player: PlayerId) -> bool {
    let razzle = active_as(m, player).and_then(|active| active.razzle.as_ref());
    razzle.is_some_and(|razzle| razzle.awaiting_second == Some(true)) || must_redeclare(m, player)
}

#[must_use]
pub fn rage_leaves_open(active: Option<&Active>) -> bool {
    active.is_some_and(|active| active.squig_rage_settled == Some(true) && active.committed != Some(true))
}

#[must_use]
pub fn activation_rolling(m: &Match, player: PlayerId) -> bool {
    active_as(m, player).is_some_and(|active| active.activation_roll_started == Some(true))
}
