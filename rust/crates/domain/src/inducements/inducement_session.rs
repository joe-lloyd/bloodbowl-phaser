use alloc::{format, string::String, vec::Vec};

use crate::{
    ids::TeamId,
    inducements::rules::{affords_inducement, to_inventory_entries, validate_inducement_selection},
    state::inducements::{CatalogEntry, Held, Inducement, Offer, SelectionLine},
};

#[must_use]
pub fn resumed_session(offer: &Offer) -> Offer {
    let confirmed = offer
        .confirmed
        .iter()
        .filter(|(_, is_confirmed)| **is_confirmed);
    Offer {
        confirmed: confirmed.map(|(team, _)| (team, true)).collect(),
        ..offer.clone()
    }
}

#[must_use]
pub fn is_confirmed(session: &Offer, team: TeamId) -> bool {
    session.confirmed.get(team) == Some(&true)
}

#[must_use]
pub fn both_confirmed(session: &Offer, teams: [TeamId; 2]) -> bool {
    teams.into_iter().all(|team| is_confirmed(session, team))
}

fn catalog_for(session: &Offer, team: TeamId) -> &[CatalogEntry] {
    session.catalogs.get(team).map_or_default(Vec::as_slice)
}

fn selection_of(session: &Offer, team: TeamId) -> Vec<SelectionLine> {
    session.selections.get(team).cloned().unwrap_or_default()
}

#[must_use]
pub fn session_offer(session: &Offer, teams: [TeamId; 2]) -> Offer {
    Offer {
        selections: teams
            .into_iter()
            .map(|team| (team, selection_of(session, team)))
            .collect(),
        confirmed: teams
            .into_iter()
            .map(|team| (team, is_confirmed(session, team)))
            .collect(),
        ..session.clone()
    }
}

#[must_use]
pub fn may_still_buy(session: &Offer, team: TeamId) -> bool {
    affords_inducement(catalog_for(session, team), session.budgets.count(team))
}

fn check(session: &Offer, team: TeamId, selection: &[SelectionLine]) -> Result<(), String> {
    let errors = validate_inducement_selection(
        catalog_for(session, team),
        session.budgets.count(team),
        selection,
    );
    if errors.is_empty() {
        Ok(())
    } else {
        Err(errors.join(","))
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Purchase<'a> {
    pub inducement: &'a str,
    pub quantity: i32,
}

pub fn select(session: &mut Offer, team: TeamId, purchase: Purchase) -> Result<(), String> {
    if is_confirmed(session, team) {
        return Err("already-confirmed".into());
    }
    if !session.catalogs.has(team) {
        return Err("unknown-team".into());
    }
    let Purchase {
        inducement: word,
        quantity,
    } = purchase;
    if quantity < 0 {
        return Err("invalid-quantity".into());
    }
    let inducement = Inducement::from_word(word);
    let mut next = selection_of(session, team);
    next.retain(|line| Some(line.inducement) != inducement);
    match inducement {
        Some(inducement) if quantity > 0 => next.push(SelectionLine {
            inducement,
            quantity,
        }),
        None if quantity > 0 => return Err(format!("inducement-not-offered:{word}")),
        Some(_) | None => {}
    }
    check(session, team, &next)?;
    session.selections.set(team, next);
    Ok(())
}

pub fn confirm(session: &mut Offer, team: TeamId) -> Result<(), String> {
    if !session.catalogs.has(team) {
        return Err("unknown-team".into());
    }
    if !is_confirmed(session, team) {
        check(session, team, &selection_of(session, team))?;
        session.confirmed.set(team, true);
    }
    Ok(())
}

#[must_use]
pub fn to_inventory(session: &Offer) -> Vec<Held> {
    let bought = |team| {
        to_inventory_entries(
            catalog_for(session, team),
            team,
            &selection_of(session, team),
        )
    };
    session
        .confirmed
        .iter()
        .flat_map(|(team, _)| bought(team))
        .collect()
}
