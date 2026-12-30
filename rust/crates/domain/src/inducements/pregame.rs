use crate::{
    game::{Flow, Match, fault},
    ids::TeamId,
    state::{
        inducements::Pregame,
        words::{Phase, SubPhase},
    },
};

#[must_use]
pub const fn is_pregame_opening(m: &Match) -> bool {
    matches!(m.phase, Phase::Setup)
        && m.turn.number == 0
        && matches!(
            m.sub_phase,
            Some(SubPhase::Intro | SubPhase::Weather | SubPhase::CoinFlip)
        )
}

pub fn assert_pregame_purchases_complete(m: &Match) -> Flow {
    let is_open =
        |pregame: &Pregame| pregame.complete != Some(true) || pregame.resolving == Some(true);
    if m.pregame.as_ref().is_some_and(is_open) {
        fault("inducements-not-confirmed")
    } else {
        Ok(())
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Shopper {
    pub team: TeamId,
    pub value: i32,
}

#[must_use]
pub const fn buy_order(home: Shopper, away: Shopper) -> [TeamId; 2] {
    if away.value > home.value {
        [away.team, home.team]
    } else {
        [home.team, away.team]
    }
}

#[must_use]
pub fn shopping_team(pregame: &Pregame, teams: [TeamId; 2]) -> Option<TeamId> {
    let offer = pregame
        .offer
        .as_ref()
        .filter(|_| pregame.complete != Some(true))?;
    let order = pregame.buy_order.as_deref().unwrap_or(&teams);
    order
        .iter()
        .copied()
        .find(|&team| offer.confirmed.get(team) != Some(&true))
}
