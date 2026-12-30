use crate::{
    game::{Flow, Match},
    ids::TeamId,
    inducements::inventory::inducement_count,
    state::{inducements::Inducement, team::Team, words::Half},
    table::Table,
};

const MAX_TEAM_REROLLS: i32 = 6;

#[must_use]
pub const fn current_half(m: &Match) -> Half {
    if m.turn.is_half2 {
        Half::Second
    } else {
        Half::First
    }
}

fn team_rerolls_this_half(m: &Match, team: &Team) -> i32 {
    let chef = m
        .inducements
        .as_ref()
        .and_then(|inducements| inducements.master_chef.as_ref());
    let swing = chef
        .filter(|chef| chef.half == current_half(m))
        .map_or(0, |chef| chef.rerolls.count(team.id));
    (team.card.rerolls + inducement_count(m, team.id, Inducement::ExtraTeamTraining) + swing)
        .clamp(0, MAX_TEAM_REROLLS)
}

#[must_use]
pub fn team_rerolls_left(m: &Match, team: &Team) -> i32 {
    let used = m
        .team_rerolls_used
        .as_ref()
        .map_or(0, |used| used.count(team.id));
    (team_rerolls_this_half(m, team) - used).max(0)
}

pub fn spend_team_reroll(m: &mut Match, team: TeamId) -> Flow<bool> {
    if team_rerolls_left(m, m.team(team)?) <= 0 {
        return Ok(false);
    }
    m.team_rerolls_used.get_or_insert_default().add(team, 1);
    Ok(true)
}

pub fn replenish_team_rerolls(m: &mut Match) -> Flow {
    if m.format.rules.format.do_rerolls_refill_at_half {
        m.team_rerolls_used = Some(Table::default());
    }
    Ok(())
}
