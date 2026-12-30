use alloc::vec::Vec;

use crate::{
    game::Match,
    state::{player::Player, words::KeyWord},
};

#[must_use]
pub fn is_thrall_lineman(player: &Player) -> bool {
    player.has_keyword(KeyWord::Thrall) && player.has_keyword(KeyWord::Lineman)
}

fn is_near_thrall(vampire: &Player, mate: &Player) -> bool {
    mate.id != vampire.id
        && vampire
            .at
            .zip(mate.at)
            .is_some_and(|(from, at)| at.is_beside(from))
        && is_thrall_lineman(mate)
}

#[must_use]
pub fn adjacent_thralls<'a>(vampire: &Player, teammates: &[&'a Player]) -> Vec<&'a Player> {
    let mut near: Vec<&Player> = teammates
        .iter()
        .copied()
        .filter(|mate| is_near_thrall(vampire, mate))
        .collect();
    near.sort_by_key(|mate| mate.at.map(|at| (at.y, at.x)));
    near
}

#[must_use]
pub fn hungry_with_no_thrall(m: &Match, vampire: &Player, teammates: &[&Player]) -> bool {
    let active = m.active_as(vampire.id);
    active.is_some_and(|active| active.bloodlust_unsated == Some(true))
        && !teammates.iter().any(|mate| is_near_thrall(vampire, mate))
}
