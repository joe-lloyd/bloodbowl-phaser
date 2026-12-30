use crate::state::player::Player;

#[must_use]
pub fn is_legal_handoff_target(hander: &Player, mate: &Player) -> bool {
    let is_beside = hander
        .at
        .zip(mate.at)
        .is_some_and(|(from, to)| from.is_beside(to));
    mate.id != hander.id && mate.team == hander.team && is_beside && mate.has_tackle_zone()
}

pub fn legal_handoff_targets<'a>(
    hander: &'a Player,
    teammates: &'a [&'a Player],
) -> impl Iterator<Item = &'a Player> {
    teammates
        .iter()
        .copied()
        .filter(move |mate| is_legal_handoff_target(hander, mate))
}
