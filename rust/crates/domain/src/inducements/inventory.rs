use crate::{
    game::{Flow, Match},
    ids::TeamId,
    state::inducements::{Held, Inducement, Provenance},
};

fn purchased(m: &Match, team: TeamId, inducement: Inducement) -> impl Iterator<Item = &Held> {
    m.inducements
        .iter()
        .flat_map(|inducements| &inducements.inventory)
        .filter(move |entry| entry.owner == team && entry.inducement == inducement)
}

#[must_use]
pub fn inducement_count(m: &Match, team: TeamId, inducement: Inducement) -> i32 {
    purchased(m, team, inducement)
        .map(|entry| entry.quantity)
        .sum()
}

#[must_use]
pub fn inducement_uses_left(m: &Match, team: TeamId, inducement: Inducement) -> i32 {
    purchased(m, team, inducement)
        .map(|entry| entry.remaining)
        .sum()
}

pub fn spend_inducement(m: &mut Match, team: TeamId, inducement: Inducement) -> Flow<bool> {
    let entry = m
        .inducements
        .iter_mut()
        .flat_map(|inducements| &mut inducements.inventory)
        .find(|entry| entry.owner == team && entry.inducement == inducement && entry.remaining > 0);
    let Some(entry) = entry else {
        return Ok(false);
    };
    entry.remaining = entry.remaining.saturating_sub(1);
    Ok(true)
}

pub fn grant_free_potion(m: &mut Match, team: TeamId, kind: Inducement) -> Flow {
    m.inducements.get_or_insert_default().inventory.push(Held {
        inducement: kind,
        owner: team,
        quantity: 1,
        remaining: 1,
        price: 0,
        provenance: Provenance::Free,
        duration: None,
    });
    Ok(())
}

#[must_use]
pub fn ko_recovery_bonus(m: &Match, team: TeamId) -> i32 {
    inducement_count(m, team, Inducement::BlitzersBestKegs)
        + inducement_count(m, team, Inducement::SnackStand)
}
