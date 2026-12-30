use alloc::vec::Vec;
use core::borrow::Borrow;

use super::{
    assist_validator::{GetValidAssistsArgs, get_valid_assists},
    block_validator::count,
};
use crate::{
    ids::PlayerId,
    state::{player::Player, questions::AssistAction},
};

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct FoulAnalysis {
    pub offensive_assists: Vec<PlayerId>,
    pub defensive_assists: Vec<PlayerId>,
    pub modifier: i32,
}

#[must_use]
pub fn analyze_foul<P: Borrow<Player>>(
    fouler: &Player,
    target: &Player,
    all_players: &[P],
) -> FoulAnalysis {
    let assists = |subject, opponent| -> Vec<PlayerId> {
        let side = GetValidAssistsArgs {
            subject,
            opponent,
            all_players,
            action: AssistAction::Foul,
            active_team: None,
        };
        get_valid_assists(side).map(|mate| mate.id).collect()
    };
    let offensive_assists = assists(fouler, target);
    let defensive_assists = assists(target, fouler);
    let modifier = count(&offensive_assists) - count(&defensive_assists);
    FoulAnalysis {
        offensive_assists,
        defensive_assists,
        modifier,
    }
}
