use alloc::{string::String, vec::Vec};

use crate::{
    events::Event,
    game::{Flow, Match, fault},
    ids::TeamId,
    inducements::{
        catalog::{inducement_catalog, starting_free_inducements},
        drive_inducements::{holds_drive_inducements, pre_drive_inducements},
        inducement_session::{
            Purchase, both_confirmed, confirm, is_confirmed, may_still_buy, resumed_session,
            select, session_offer, to_inventory,
        },
        inventory::grant_free_potion,
        match_inducements::get_match_inducements,
        pregame::{Shopper, buy_order, is_pregame_opening, shopping_team},
        pregame_tables::{appoint_team_captains, resolve_pregame_inducements},
        rules::{calculate_inducement_budgets, draft_list_inventory},
    },
    rules::{team_captain::captain_vacancy_candidates, team_value::match_team_value},
    state::{
        inducements::{Held, Inducement, Offer, Profile},
        team::Team,
    },
    table::Table,
};

type Operation = fn(&mut Match) -> Flow;

fn pair_ids(m: &Match) -> Flow<[TeamId; 2]> {
    let (home, away) = m.pair()?;
    Ok([home, away])
}

fn sync_board(m: &mut Match) -> Flow {
    m.emit(Event::SyncBoard(None))
}

fn sevens_inducement_profile() -> Profile {
    Profile {
        id: "sevens".into(),
        advanced_league: false,
        star_players_allowed: false,
    }
}

#[derive(Clone, Debug)]
struct Purchases {
    profile: Profile,
    budgets: Table<TeamId, i32>,
    inventory: Vec<Held>,
}

fn hold_inducements(m: &mut Match, purchases: Purchases) -> Flow {
    if let Some(pregame) = &mut m.pregame {
        pregame.resolving = Some(true);
    }
    let Purchases {
        profile,
        budgets,
        inventory,
    } = purchases;
    let held = m.inducements.get_or_insert_default();
    held.profile = Some(profile);
    held.budgets = budgets;
    held.inventory = inventory;
    for &potion in starting_free_inducements(m.format.game_type) {
        for team in pair_ids(m)? {
            grant_free_potion(m, team, potion)?;
        }
    }
    Ok(())
}

fn complete_pregame_inducements(m: &mut Match) -> Flow {
    if let Some(pregame) = &mut m.pregame {
        pregame.resolving = Some(false);
    }
    sync_board(m)
}

fn may_appoint_captains(m: &Match) -> bool {
    m.pays_winnings
        && m.teams
            .iter()
            .any(|team| !captain_vacancy_candidates(m, team).is_empty())
}

fn follow_ups(m: &mut Match) -> Vec<Operation> {
    let mut held = m.inducements.iter().flat_map(|held| &held.inventory);
    let is_rolling = held.any(is_rolled_on_a_table) && !get_match_inducements(m).rolled;
    let steps: [(bool, Operation); 4] = [
        (may_appoint_captains(m), appoint_team_captains),
        (is_rolling, resolve_pregame_inducements),
        (holds_drive_inducements(m), pre_drive_inducements),
        (m.pregame.is_some(), complete_pregame_inducements),
    ];
    steps
        .into_iter()
        .filter(|(is_due, _)| *is_due)
        .map(|(_, operation)| operation)
        .collect()
}

const fn is_rolled_on_a_table(entry: &Held) -> bool {
    matches!(
        entry.inducement,
        Inducement::PrayersToNuffle | Inducement::DesperateMeasures
    )
}

fn commit_inducements(m: &mut Match, purchases: Purchases, rest_of_caller: Operation) -> Flow {
    hold_inducements(m, purchases)?;
    let mut operations = follow_ups(m).into_iter();
    let Some(first) = operations.next() else {
        return rest_of_caller(m);
    };
    m.add_before(first, move |m| {
        operations.try_for_each(|operation| m.add(operation))?;
        rest_of_caller(m)
    })
}

pub fn hold_free_inducements(m: &mut Match, inventory: Vec<Held>) -> Flow {
    let purchases = Purchases {
        profile: sevens_inducement_profile(),
        budgets: Table::default(),
        inventory,
    };
    commit_inducements(m, purchases, |_| Ok(()))
}

fn both_draft_lists(m: &Match) -> Flow<Vec<Held>> {
    let teams = pair_ids(m)?;
    let listed = teams.into_iter().filter_map(|team| m.find_team(team));
    Ok(listed
        .flat_map(|team| draft_list_inventory(m, team))
        .collect())
}

fn fresh_session(m: &Match) -> Flow<Offer> {
    let teams = pair_ids(m)?;
    let catalog_of = |team: &Team| (team.id, inducement_catalog(m, team));
    Ok(Offer {
        profile: sevens_inducement_profile(),
        budgets: calculate_inducement_budgets(m)?,
        catalogs: teams
            .into_iter()
            .filter_map(|team| m.find_team(team))
            .map(catalog_of)
            .collect(),
        selections: Table::default(),
        confirmed: Table::default(),
    })
}

fn session(m: &mut Match) -> Flow<Offer> {
    if let Some(saved) = m
        .pregame
        .as_ref()
        .and_then(|pregame| pregame.offer.as_ref())
    {
        return Ok(resumed_session(saved));
    }
    if m.notes.inducement_session.is_none() {
        m.notes.inducement_session = Some(fresh_session(m)?);
    }
    m.notes
        .inducement_session
        .clone()
        .map_or_else(|| fault("no inducements are on offer"), Ok)
}

fn keep_session(m: &mut Match, session: Offer) -> Flow {
    let teams = pair_ids(m)?;
    match &mut m.pregame {
        Some(pregame) => pregame.offer = Some(session_offer(&session, teams)),
        None => m.notes.inducement_session = Some(session),
    }
    Ok(())
}

pub fn inducement_offer(m: &mut Match) -> Flow<Offer> {
    let teams = pair_ids(m)?;
    Ok(session_offer(&session(m)?, teams))
}

fn purchase_error(m: &Match, team: TeamId) -> Flow<Option<&'static str>> {
    let teams = pair_ids(m)?;
    let Some(pregame) = m.pregame.as_ref() else {
        return Ok(None);
    };
    let is_ready = |team: &TeamId| pregame.ready.get(*team) == Some(&true);
    Ok(if pregame.complete == Some(true) {
        Some("inducements-already-confirmed")
    } else if !teams.iter().all(is_ready) {
        Some("teams-not-ready")
    } else if !is_pregame_opening(m) {
        Some("pregame-finished")
    } else if shopping_team(pregame, teams) != Some(team) {
        Some("not-your-turn-to-buy")
    } else {
        None
    })
}

fn assert_may_buy(m: &Match, team: TeamId) -> Flow {
    purchase_error(m, team)?.map_or(Ok(()), fault)
}

fn open_offer(m: &mut Match) -> Flow {
    let [home, away] = pair_ids(m)?;
    m.notes.inducement_session = None;
    let offer = inducement_offer(m)?;
    let shopper = |team| {
        m.team(team).map(|held| Shopper {
            team,
            value: match_team_value(m, held),
        })
    };
    let order = buy_order(shopper(home)?, shopper(away)?);
    if let Some(pregame) = &mut m.pregame {
        pregame.offer = Some(offer);
        pregame.buy_order = Some(order.to_vec());
    }
    Ok(())
}

pub fn ready_inducements(m: &mut Match, team: TeamId) -> Flow<bool> {
    let teams = pair_ids(m)?;
    let is_open = is_pregame_opening(m);
    let Some(pregame) = m
        .pregame
        .as_mut()
        .filter(|pregame| is_open && pregame.complete != Some(true))
    else {
        return Ok(false);
    };
    pregame.ready.set(team, true);
    let are_all_ready = teams
        .iter()
        .all(|&team| pregame.ready.get(team) == Some(&true));
    if are_all_ready && pregame.offer.is_none() {
        open_offer(m)?;
    }
    sync_board(m)?;
    Ok(true)
}

pub fn select_inducement(m: &mut Match, team: TeamId, purchase: Purchase) -> Flow {
    assert_may_buy(m, team)?;
    let mut session = session(m)?;
    select(&mut session, team, purchase).or_else(fault::<()>)?;
    keep_session(m, session)?;
    if m.pregame.is_some() {
        sync_board(m)
    } else {
        Ok(())
    }
}

pub fn confirm_inducements(m: &mut Match, team: TeamId) -> Flow {
    let is_done = m.pregame.as_ref().is_some_and(|pregame| {
        let offer = pregame.offer.as_ref();
        pregame.complete == Some(true) || offer.is_some_and(|offer| is_confirmed(offer, team))
    });
    if is_done {
        return Ok(());
    }
    assert_may_buy(m, team)?;
    let mut session = session(m)?;
    confirm(&mut session, team).or_else(fault::<()>)?;
    record_confirmations(m, session)
}

fn record_confirmations(m: &mut Match, session: Offer) -> Flow {
    keep_session(m, session.clone())?;
    if !both_confirmed(&session, pair_ids(m)?) {
        return sync_board(m);
    }
    if let Some(pregame) = &mut m.pregame {
        pregame.complete = Some(true);
    }
    let mut inventory = both_draft_lists(m)?;
    inventory.extend(to_inventory(&session));
    let Offer {
        profile, budgets, ..
    } = session;
    commit_inducements(
        m,
        Purchases {
            profile,
            budgets,
            inventory,
        },
        sync_board,
    )
}

pub fn skip_unaffordable_inducements(m: &mut Match) -> Flow {
    let is_shopping = m
        .pregame
        .as_ref()
        .is_some_and(|pregame| pregame.offer.is_some() && pregame.complete != Some(true));
    if !is_shopping || !is_pregame_opening(m) {
        return Ok(());
    }
    let mut session = session(m)?;
    let mut broke = pair_ids(m)?.to_vec();
    broke.retain(|&team| !is_confirmed(&session, team) && !may_still_buy(&session, team));
    if broke.is_empty() {
        return Ok(());
    }
    let refused: Vec<String> = broke
        .into_iter()
        .filter_map(|team| confirm(&mut session, team).err())
        .collect();
    if let Some(reason) = refused.into_iter().next() {
        return fault(reason);
    }
    record_confirmations(m, session)
}

pub fn restore_match_inducements(m: &mut Match) -> Flow {
    if m.teams.len() != 2 || m.pregame.is_some() || m.inducements.is_some() {
        return Ok(());
    }
    let inventory = both_draft_lists(m)?;
    if inventory.is_empty() {
        return Ok(());
    }
    let budgets = calculate_inducement_budgets(m)?;
    let purchases = Purchases {
        profile: sevens_inducement_profile(),
        budgets,
        inventory,
    };
    commit_inducements(m, purchases, |_| Ok(()))
}
