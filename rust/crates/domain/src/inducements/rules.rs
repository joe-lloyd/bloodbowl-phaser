use alloc::{format, string::String, vec::Vec};

use crate::{
    game::{Flow, Match},
    ids::TeamId,
    inducements::catalog::inducement_catalog,
    rules::team_value::match_team_value,
    state::{
        inducements::{CatalogEntry, Held, Inducement, Provenance, SelectionLine},
        team::Team,
    },
    table::Table,
    wire::{Names, Wire as _},
};

const MATCHED_PLAY: &str = "matched-play";

fn is_matched_play(team: &Team) -> bool {
    team.card.advancement_mode.as_deref() == Some(MATCHED_PLAY)
}

pub fn calculate_inducement_budgets(m: &Match) -> Flow<Table<TeamId, i32>> {
    let (home, away) = m.pair()?;
    let (home, away) = (m.team(home)?, m.team(away)?);
    let lead = match_team_value(m, home).saturating_sub(match_team_value(m, away));
    let petty_cash = |team: &Team, behind: i32| {
        if is_matched_play(team) {
            0
        } else {
            behind.max(0)
        }
    };
    let budgets = [
        (home.id, petty_cash(home, lead.saturating_neg())),
        (away.id, petty_cash(away, lead)),
    ];
    Ok(budgets.into_iter().collect())
}

#[must_use]
pub fn affords_inducement(catalog: &[CatalogEntry], budget: i32) -> bool {
    catalog
        .iter()
        .any(|entry| entry.max_count > 0 && entry.price <= budget)
}

fn catalog_entry(catalog: &[CatalogEntry], inducement: Inducement) -> Option<&CatalogEntry> {
    catalog.iter().find(|entry| entry.inducement == inducement)
}

fn line_cost(catalog: &[CatalogEntry], line: &SelectionLine) -> Result<i32, String> {
    let SelectionLine {
        inducement,
        quantity,
    } = line;
    if *inducement == Inducement::StarPlayer {
        return Err("star-players-unavailable-in-sevens".into());
    }
    let Some(entry) = catalog_entry(catalog, *inducement) else {
        return Err(format!("inducement-not-offered:{inducement}"));
    };
    if *quantity > entry.max_count {
        return Err(format!(
            "quantity-exceeds-limit:{inducement}:{quantity}>{}",
            entry.max_count
        ));
    }
    Ok(entry.price.saturating_mul(*quantity))
}

#[must_use]
pub fn validate_inducement_selection(
    catalog: &[CatalogEntry],
    budget: i32,
    selection: &[SelectionLine],
) -> Vec<String> {
    let mut errors = Vec::new();
    let mut total_cost = 0_i32;
    for line in selection.iter().filter(|line| line.quantity > 0) {
        match line_cost(catalog, line) {
            Ok(cost) => total_cost = total_cost.saturating_add(cost),
            Err(error) => errors.push(error),
        }
    }
    if total_cost > budget {
        errors.push(format!("budget-exceeded:{total_cost}>{budget}"));
    }
    errors
}

#[must_use]
pub fn to_inventory_entries(
    catalog: &[CatalogEntry],
    owner: TeamId,
    selection: &[SelectionLine],
) -> Vec<Held> {
    let held = |line: &SelectionLine| {
        catalog_entry(catalog, line.inducement).map(|entry| Held {
            inducement: line.inducement,
            owner,
            quantity: line.quantity,
            remaining: line.quantity,
            price: entry.price.saturating_mul(line.quantity),
            provenance: Provenance::Purchased,
            duration: None,
        })
    };
    selection
        .iter()
        .filter(|line| line.quantity > 0)
        .filter_map(held)
        .collect()
}

#[must_use]
pub fn draft_list_inventory(m: &Match, team: &Team) -> Vec<Held> {
    let drafted = team
        .rest
        .get("draftInducements")
        .filter(|_| is_matched_play(team));
    let selection =
        drafted.and_then(|json| Vec::<SelectionLine>::from_json(json, &Names::default()).ok());
    to_inventory_entries(
        &inducement_catalog(m, team),
        team.id,
        &selection.unwrap_or_default(),
    )
}
