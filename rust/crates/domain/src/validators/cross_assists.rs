use alloc::vec::Vec;

use super::{
    assist_validator::{AssistQuestion, lends_assist},
    block_validator::{BlockDiceCount, block_dice_for_strength, count},
};
use crate::{
    events::BlockAnalysis,
    game::Match,
    ids::{PlayerId, TeamId},
    state::{
        player::Player,
        questions::{AssistAction, AssistOffer, AssistSide},
    },
};

#[derive(Clone, Copy)]
pub struct Contact<'a> {
    pub attacker: &'a Player,
    pub defender: &'a Player,
    pub action: AssistAction,
    pub active_team: Option<TeamId>,
}

#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Lent {
    pub attacker: Vec<PlayerId>,
    pub defender: Vec<PlayerId>,
}

#[derive(Clone, Debug, PartialEq)]
pub struct TeamOffers {
    pub team: TeamId,
    pub offers: Vec<AssistOffer>,
}

fn sides_for(assister: &Player, contact: Contact, all_players: &[&Player]) -> Vec<AssistSide> {
    let Contact {
        attacker,
        defender,
        action,
        active_team,
    } = contact;
    let involved = &[attacker.id, defender.id];
    let does_lend = |side: &AssistSide| {
        let opponent = match side {
            AssistSide::Attacker => defender,
            AssistSide::Defender => attacker,
        };
        lends_assist(&AssistQuestion {
            assister,
            opponent,
            involved,
            all_players,
            action,
            active_team,
        })
    };
    AssistSide::ALL.iter().copied().filter(does_lend).collect()
}

#[must_use]
pub fn cross_assist_offers(m: &Match, contact: Contact) -> Vec<TeamOffers> {
    let Contact {
        attacker, defender, ..
    } = contact;
    if attacker.team == defender.team {
        return Vec::new();
    }
    let all_players: Vec<&Player> = m.everyone().collect();
    let offers_of = |team| {
        let offer = |player: &Player| AssistOffer {
            player: player.id,
            sides: sides_for(player, contact, &all_players),
        };
        m.squad(team)
            .map(offer)
            .filter(|offer| !offer.sides.is_empty())
            .collect()
    };
    m.rivals_of(attacker.team)
        .into_iter()
        .filter(|team| *team != defender.team)
        .map(|team| TeamOffers {
            team,
            offers: offers_of(team),
        })
        .filter(|offered| !offered.offers.is_empty())
        .collect()
}

#[must_use]
pub fn lent_count(lent: &Lent) -> i32 {
    count(&lent.attacker) + count(&lent.defender)
}

#[must_use]
pub fn with_lent(analysis: BlockAnalysis, lent: &Lent) -> BlockAnalysis {
    if lent_count(lent) == 0 {
        return analysis;
    }
    let mut helped = analysis;
    helped.attacker_st += count(&lent.attacker);
    helped.defender_st += count(&lent.defender);
    helped.attacker_assists.extend(&lent.attacker);
    helped.defender_assists.extend(&lent.defender);
    let BlockDiceCount {
        dice_count,
        is_uphill,
    } = block_dice_for_strength(helped.attacker_st, helped.defender_st);
    helped.dice_count = dice_count;
    helped.is_uphill = is_uphill;
    helped
}
