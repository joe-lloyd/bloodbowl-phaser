use crate::{
    game::Match,
    state::{player::Player, team::Team},
    variants::InjuryTable,
};

#[derive(Clone, Copy, PartialEq, Eq)]
enum InjuryRules {
    ThisGame,
    Carried,
    Lasting,
}

fn injury_rules(m: &Match, team: &Team) -> InjuryRules {
    if !m.is_competition {
        return InjuryRules::ThisGame;
    }
    match team.card.advancement_mode.as_deref() {
        Some("sevens-skill-selection") => InjuryRules::Carried,
        Some("advanced-league") => InjuryRules::Lasting,
        _ => InjuryRules::ThisGame,
    }
}

#[must_use]
pub fn carries_injuries(m: &Match, team: &Team) -> bool {
    injury_rules(m, team) != InjuryRules::ThisGame
}

#[must_use]
pub fn injury_table_for(m: &Match, team: Option<&Team>) -> InjuryTable {
    if team.is_some_and(|team| injury_rules(m, team) == InjuryRules::Lasting) {
        m.format.rules.lasting_injuries
    } else {
        m.format.rules.short_injuries
    }
}

#[must_use]
pub fn player_injury_table(m: &Match, player: &Player) -> InjuryTable {
    injury_table_for(m, m.find_team(player.team))
}
