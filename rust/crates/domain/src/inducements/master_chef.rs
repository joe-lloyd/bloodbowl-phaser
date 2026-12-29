use alloc::format;

use crate::{
    events::Event,
    game::{Flow, Match},
    ids::TeamId,
    inducements::inventory::inducement_count,
    rules::team_rerolls::current_half,
    state::inducements::{Inducement, MasterChef},
    table::Table,
};

const COOKING_DICE: usize = 3;
const STEALS_ON: i32 = 4;

fn cook(m: &mut Match, team: TeamId, opponent: TeamId) -> Flow<i32> {
    let reason = format!("Halfling Master Chef ({})", m.team(team)?.name());
    let rolls = m.roll_multiple_d6(&reason, COOKING_DICE, Some(team))?;
    let stolen = rolls.iter().map(|&roll| i32::from(roll >= STEALS_ON)).sum();
    let text = format!(
        "Halfling Master Chef — {} takes {stolen} team re-roll(s) from {} this half",
        m.team(team)?.name(),
        m.team(opponent)?.name()
    );
    m.emit(Event::GameLog(text))?;
    Ok(stolen)
}

pub fn roll_master_chefs(m: &mut Match) -> Flow {
    let (home, away) = m.pair()?;
    let half = current_half(m);
    let is_cooked = |cooked: &MasterChef| cooked.half == half;
    let Some(inducements) = &m.inducements else {
        return Ok(());
    };
    if inducements.master_chef.as_ref().is_some_and(is_cooked) {
        return Ok(());
    }
    let has_chef = |team: TeamId| inducement_count(m, team, Inducement::HalflingMasterChef) > 0;
    let cooks = [(home, away, has_chef(home)), (away, home, has_chef(away))];
    if cooks.iter().all(|(_, _, has_chef)| !has_chef) {
        return Ok(());
    }
    let mut rerolls: Table<TeamId, i32> = [(home, 0), (away, 0)].into_iter().collect();
    for (team, opponent, _) in cooks.into_iter().filter(|(_, _, has_chef)| *has_chef) {
        let stolen = cook(m, team, opponent)?;
        rerolls.add(team, stolen);
        rerolls.add(opponent, stolen.saturating_neg());
    }
    if let Some(inducements) = &mut m.inducements {
        inducements.master_chef = Some(MasterChef { half, rerolls });
    }
    Ok(())
}
