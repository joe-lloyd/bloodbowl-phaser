use crate::{game::Match, json::Json, rules::raise_dead::has_roster_rule, state::team::Team};

pub const BRIBERY_AND_CORRUPTION: &str = "Bribery and Corruption";
pub const MASTERS_OF_UNDEATH: &str = "Masters of Undeath";
pub const FAVOURED_OF_NURGLE: &str = "Favoured of Nurgle";
const FAVOURED_OF: &str = "Favoured of";
const FAVOURED_OF_KHORNE: &str = "Favoured of Khorne";
const FAVOURED_OF_UNDIVIDED: &str = "Favoured of Undivided";

fn plays_in(m: &Match, team: &Team, league: &str) -> bool {
    let roster = m.library.rosters.get(&*team.card.roster);
    let first = roster.and_then(|roster| roster.get("leagues")?.list()?.first()?.text());
    team.card.league.as_deref().or(first) == Some(league)
}

fn has_league_rule(m: &Match, team: &Team, rule: &str) -> bool {
    rule == FAVOURED_OF_KHORNE && &*team.card.roster == "Norse" && plays_in(m, team, "Chaos Clash")
}

fn is_favoured(m: &Match, team: &Team, rule: &str) -> bool {
    let alignment = team
        .card
        .favoured_of
        .as_deref()
        .unwrap_or(FAVOURED_OF_UNDIVIDED);
    alignment == rule && has_roster_rule(m, team, FAVOURED_OF)
}

#[must_use]
pub fn has_team_special_rule(m: &Match, team: &Team, rule: &str) -> bool {
    (rule != FAVOURED_OF && has_roster_rule(m, team, rule))
        || is_favoured(m, team, rule)
        || has_league_rule(m, team, rule)
}

#[must_use]
pub fn may_hire_apothecary(m: &Match, team: &Team) -> bool {
    let roster = m.library.rosters.get(&*team.card.roster);
    roster.and_then(|roster| roster.get("apothecary")) == Some(&Json::Flag(true))
}
