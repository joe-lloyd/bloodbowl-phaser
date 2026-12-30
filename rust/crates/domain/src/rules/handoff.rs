use crate::state::player::Player;

pub const NOT_ADJACENT: &str = "not adjacent";

#[must_use]
pub fn handoff_target_refusal_reason(hander: &Player, mate: &Player) -> Option<&'static str> {
    if mate.id == hander.id {
        return Some("cannot hand off to yourself");
    }
    if mate.team != hander.team {
        return Some("not a team-mate");
    }
    let squares = hander.at.zip(mate.at);
    if !squares.is_some_and(|(from, to)| from.is_beside(to)) {
        return Some(NOT_ADJACENT);
    }
    (!mate.has_tackle_zone()).then_some("has lost their Tackle Zone")
}

#[must_use]
pub fn is_legal_handoff_target(hander: &Player, mate: &Player) -> bool {
    handoff_target_refusal_reason(hander, mate).is_none()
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
