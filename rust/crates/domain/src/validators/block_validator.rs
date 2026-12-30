use alloc::vec::Vec;
use core::borrow::Borrow;

use super::assist_validator::{GetValidAssistsArgs, get_valid_assists};
use crate::{
    events::BlockAnalysis,
    ids::{PlayerId, TeamId},
    rules::pitch_squares::barricade_between,
    state::{player::Player, questions::AssistAction, words::Stat},
    variants::Format,
};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct BlockDiceCount {
    pub dice_count: i32,
    pub is_uphill: bool,
}

#[must_use]
pub const fn block_dice_for_strength(attacker_st: i32, defender_st: i32) -> BlockDiceCount {
    let is_uphill = attacker_st < defender_st;
    let (weaker, stronger) = if is_uphill {
        (attacker_st, defender_st)
    } else {
        (defender_st, attacker_st)
    };
    let dice_count = if weaker == stronger {
        1
    } else if stronger > weaker.saturating_mul(2) {
        3
    } else {
        2
    };
    BlockDiceCount {
        dice_count,
        is_uphill,
    }
}

#[derive(Clone, Copy)]
pub struct AnalyzeBlockArgs<'a, P = &'a Player> {
    pub attacker: &'a Player,
    pub defender: &'a Player,
    pub all_players: &'a [P],
    pub active_team: Option<TeamId>,
}

pub(crate) fn count(players: &[PlayerId]) -> i32 {
    i32::try_from(players.len()).unwrap_or(i32::MAX)
}

#[must_use]
pub fn analyze_block<P: Borrow<Player>>(
    format: &Format,
    args: &AnalyzeBlockArgs<P>,
) -> BlockAnalysis {
    let &AnalyzeBlockArgs {
        attacker,
        defender,
        all_players,
        active_team,
    } = args;
    let assists = |subject, opponent| -> Vec<PlayerId> {
        let action = AssistAction::Block;
        let side = GetValidAssistsArgs {
            subject,
            opponent,
            all_players,
            action,
            active_team,
        };
        get_valid_assists(side).map(|mate| mate.id).collect()
    };
    let attacker_assists = assists(attacker, defender);
    let defender_assists = assists(defender, attacker);
    let squares = attacker.at.zip(defender.at);
    let barricade_cover = squares.is_some_and(|(from, to)| barricade_between(format, from, to));
    let attacker_st = attacker.stats.get(Stat::St) + count(&attacker_assists);
    let defender_st =
        defender.stats.get(Stat::St) + i32::from(barricade_cover) + count(&defender_assists);
    let BlockDiceCount {
        dice_count,
        is_uphill,
    } = block_dice_for_strength(attacker_st, defender_st);
    BlockAnalysis {
        dice_count,
        is_uphill,
        attacker_st,
        defender_st,
        barricade_cover,
        attacker_assists,
        defender_assists,
    }
}

#[cfg(test)]
mod tests {
    use super::{BlockDiceCount, block_dice_for_strength};

    #[test]
    fn block_dice_by_strength() {
        let table = [
            ((3, 3), (1, false)),
            ((4, 3), (2, false)),
            ((6, 3), (2, false)),
            ((7, 3), (3, false)),
            ((3, 4), (2, true)),
            ((3, 6), (2, true)),
            ((3, 7), (3, true)),
        ];
        for ((attacker, defender), (dice_count, is_uphill)) in table {
            assert_eq!(
                block_dice_for_strength(attacker, defender),
                BlockDiceCount {
                    dice_count,
                    is_uphill
                },
                "{attacker} against {defender}"
            );
        }
    }
}
