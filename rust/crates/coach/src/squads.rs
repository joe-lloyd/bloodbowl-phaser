use domain::{
    game::Match,
    ids::{PlayerId, TeamId},
    rules::{
        injury_tables::{Knockout, knockout_recovery_target},
        team_value::player_value,
    },
    state::{player::Player, words::Status},
};

use crate::chance::d6;

const WORTH_UNIT: f64 = 100_000.0;

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct HalvesLeft {
    pub this_half: f64,
    pub next_half: f64,
}

fn halves_missed(m: &Match, player: &Player, left: HalvesLeft) -> f64 {
    let HalvesLeft {
        this_half,
        next_half,
    } = left;
    match player.status {
        Status::Ko => {
            let is_serious = |serious: &[PlayerId]| serious.contains(&player.id);
            let is_serious = m.serious_knockouts.as_deref().is_some_and(is_serious);
            let knockout = if is_serious {
                Knockout::Serious
            } else {
                Knockout::Ordinary
            };
            let back = d6(knockout_recovery_target(
                m.format.rules.short_injuries,
                knockout,
            ));
            this_half + next_half * (1.0 - back)
        }
        Status::Injured | Status::Dead | Status::Removed => this_half + next_half,
        Status::Active | Status::Prone | Status::Stunned | Status::Reserve => 0.0,
    }
}

#[must_use]
pub fn gone_worth(m: &Match, team: TeamId, left: HalvesLeft) -> f64 {
    m.squad(team).fold(0.0, |sum, player| {
        sum + (f64::from(player_value(player)) / WORTH_UNIT) * halves_missed(m, player, left)
    })
}
