use alloc::vec::Vec;

use crate::{
    game::Match,
    json::Json,
    rules::team_allegiance::{
        BRIBERY_AND_CORRUPTION, FAVOURED_OF_NURGLE, MASTERS_OF_UNDEATH, has_team_special_rule,
        may_hire_apothecary,
    },
    state::{
        inducements::{CatalogEntry, Inducement},
        team::Team,
        words::MatchType,
    },
};

pub const NO_PURCHASE_LIMIT: i32 = 99;

const fn line(inducement: Inducement, max_count: i32, price: i32) -> CatalogEntry {
    CatalogEntry {
        inducement,
        price,
        max_count,
    }
}

fn master_chef(team: &Team) -> CatalogEntry {
    let price = if &*team.card.roster == "Halfling" {
        100_000
    } else {
        300_000
    };
    line(Inducement::HalflingMasterChef, 1, price)
}

fn healers(m: &Match, team: &Team) -> Vec<CatalogEntry> {
    let offers = [
        (
            may_hire_apothecary(m, team),
            Inducement::WanderingApothecary,
        ),
        (
            has_team_special_rule(m, team, MASTERS_OF_UNDEATH),
            Inducement::MortuaryAssistant,
        ),
        (
            has_team_special_rule(m, team, FAVOURED_OF_NURGLE),
            Inducement::PlagueDoctor,
        ),
    ];
    offers
        .into_iter()
        .filter(|(is_offered, _)| *is_offered)
        .map(|(_, healer)| line(healer, 1, 100_000))
        .collect()
}

#[must_use]
pub fn sevens_inducement_catalog(m: &Match, team: &Team) -> Vec<CatalogEntry> {
    let bribe = if has_team_special_rule(m, team, BRIBERY_AND_CORRUPTION) {
        50_000
    } else {
        100_000
    };
    let mut catalog = Vec::from([
        line(Inducement::TempAgencyCheerleader, 2, 15_000),
        line(Inducement::PartTimeAssistantCoach, 2, 15_000),
        line(Inducement::BlitzersBestKegs, 2, 50_000),
        line(Inducement::PrayersToNuffle, 2, 25_000),
        line(Inducement::ExtraTeamTraining, 6, 125_000),
        line(Inducement::Bribe, 2, bribe),
    ]);
    catalog.extend(healers(m, team));
    catalog.extend([
        master_chef(team),
        line(Inducement::DesperateMeasures, 5, 50_000),
    ]);
    catalog
}

fn format_catalog(m: &Match, team: &Team) -> Vec<CatalogEntry> {
    match m.format.game_type {
        MatchType::Sevens => sevens_inducement_catalog(m, team),
        MatchType::StreetBowl => Vec::from([
            line(Inducement::MagicPotion, NO_PURCHASE_LIMIT, 50_000),
            master_chef(team),
        ]),
        MatchType::BeachBowl => Vec::from([
            line(Inducement::BlitzersBestKegs, 2, 50_000),
            master_chef(team),
            line(Inducement::Souvenir, NO_PURCHASE_LIMIT, 50_000),
        ]),
        MatchType::GutterBowl => Vec::from([
            line(Inducement::LesserMagicPotion, NO_PURCHASE_LIMIT, 50_000),
            line(Inducement::SuperiorMagicPotion, NO_PURCHASE_LIMIT, 100_000),
            line(Inducement::Sawbones, 1, 50_000),
            line(Inducement::SnackStand, 1, 100_000),
            line(Inducement::NoviceWizard, 1, 100_000),
        ]),
        MatchType::Deathbowl => Vec::new(),
    }
}

const fn is_reroll_source(inducement: Inducement) -> bool {
    matches!(
        inducement,
        Inducement::ExtraTeamTraining | Inducement::HalflingMasterChef
    )
}

#[must_use]
pub fn inducement_catalog(m: &Match, team: &Team) -> Vec<CatalogEntry> {
    let is_barred = team.rest.get("rerollsBarred") == Some(&Json::Flag(true));
    let mut catalog = format_catalog(m, team);
    catalog.retain(|entry| !is_barred || !is_reroll_source(entry.inducement));
    catalog
}

#[must_use]
pub const fn starting_free_inducements(game_type: MatchType) -> &'static [Inducement] {
    match game_type {
        MatchType::StreetBowl => &[Inducement::MagicPotion],
        MatchType::Sevens | MatchType::BeachBowl | MatchType::GutterBowl | MatchType::Deathbowl => {
            &[]
        }
    }
}
