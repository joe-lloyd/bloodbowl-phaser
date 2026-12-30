use alloc::{sync::Arc, vec::Vec};

use crate::{
    game::{Flow, Match},
    ids::PlayerId,
    rolls::{Check, Checked},
    rules::marking::{count_marking, marking_players},
    square::Square,
    state::{player::Player, words::Stat},
};

#[must_use]
pub fn leaving_marker<'a>(
    from: Square,
    to: Square,
    opponents: &'a [&'a Player],
) -> Option<&'a Player> {
    let markers: Vec<&'a Player> = marking_players(from, opponents).collect();
    let is_left_behind = |marker: &&&Player| marker.at.is_some_and(|at| at.distance(to) > 1);
    markers
        .iter()
        .find(is_left_behind)
        .or_else(|| markers.first())
        .copied()
}

#[must_use]
pub fn calculate_dodge_modifiers(to: Square, opponents: &[&Player]) -> i32 {
    -count_marking(to, opponents)
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Dodged {
    pub check: Checked,
    pub target: i32,
}

pub fn attempt_dodge(m: &mut Match, player: PlayerId, modifiers: i32) -> Flow<Dodged> {
    let dodger = m.player(player)?;
    let (card, target) = (Arc::clone(&dodger.card), dodger.stats.get(Stat::Ag));
    let check = Check {
        reason: "Dodge",
        target,
        modifier: modifiers,
        player: Some(&card.name),
        team: None,
    };
    Ok(Dodged {
        check: m.roll_skill_check(check)?,
        target,
    })
}
