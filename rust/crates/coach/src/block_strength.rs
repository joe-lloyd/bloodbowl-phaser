use domain::{
    events::BlockAnalysis,
    skill::Skill,
    skills::{reroll_arbiter::team_reroll_available, skill_in_effect::has_skill_in_effect},
    state::{player::Player, words::Stat},
    validators::block_validator::{BlockDiceCount, block_dice_for_strength},
};

use crate::{
    block_assists::{Contact, Placed, Strength, block_strengths},
    block_dice::{BlockFaces, Chooser},
    board::{Board, NOWHERE},
    chance::{BlockDice, BlockOdds, block_odds, d6, team_reroll_works},
    wrestle::{Matchup, block_faces},
};

const D6_CAP: i32 = 6;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum BlockStage {
    Declared,
    Relocated,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Pool {
    pub chance: f64,
    pub dice: usize,
    pub chooser: Chooser,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Pools {
    first: Pool,
    second: Option<Pool>,
}

impl Pools {
    pub fn iter(&self) -> impl Iterator<Item = &Pool> {
        core::iter::once(&self.first).chain(&self.second)
    }
}

impl From<&BlockAnalysis> for Strength {
    fn from(analysis: &BlockAnalysis) -> Self {
        Self {
            attacker_st: analysis.attacker_st,
            defender_st: analysis.defender_st,
        }
    }
}

fn matched_strength(matchup: &Matchup) -> f64 {
    let defence = matchup.defender.stats.get(Stat::St);
    let gap = defence - matchup.attacker.stats.get(Stat::St);
    if gap <= 0 || defence >= D6_CAP || !matchup.attacker.has(Skill::Dauntless) {
        return 0.0;
    }
    d6(gap + 1)
}

fn pool_of(strength: Strength, chance: f64) -> Pool {
    let BlockDiceCount {
        dice_count,
        is_uphill,
    } = block_dice_for_strength(strength.attacker_st, strength.defender_st);
    Pool {
        chance,
        dice: usize::try_from(dice_count).unwrap_or(1),
        chooser: if is_uphill {
            Chooser::Defender
        } else {
            Chooser::Attacker
        },
    }
}

#[must_use]
pub fn block_pools(matchup: &Matchup, strength: Strength, stage: BlockStage) -> Pools {
    let Matchup {
        attacker,
        defender,
        is_blitz,
        ..
    } = matchup;
    let is_declared = stage == BlockStage::Declared;
    let horns = i32::from(is_declared && *is_blitz && attacker.has(Skill::Horns));
    let base = strength.attacker_st + horns;
    let matched = if is_declared {
        matched_strength(matchup)
    } else {
        0.0
    };
    let is_repulsed =
        has_skill_in_effect(defender, Skill::FoulAppearance) && !attacker.has(Skill::BallAndChain);
    let proceeds = if is_repulsed { d6(2) } else { 1.0 };
    let roll = |attacker_st, chance| {
        pool_of(
            Strength {
                attacker_st,
                ..strength
            },
            proceeds * chance,
        )
    };
    if matched <= 0.0 {
        return Pools {
            first: roll(base, 1.0),
            second: None,
        };
    }
    let raised = base + defender.stats.get(Stat::St) - attacker.stats.get(Stat::St);
    Pools {
        first: roll(base, 1.0 - matched),
        second: Some(roll(raised, matched)),
    }
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct BlockRoll {
    pub pools: Pools,
    pub faces: BlockFaces,
    pub reroll: f64,
}

#[must_use]
pub fn expected_block_with(roll: &BlockRoll, odds: impl Fn(&BlockDice) -> BlockOdds) -> BlockOdds {
    let BlockRoll {
        pools,
        faces,
        reroll,
    } = *roll;
    let mut expected = BlockOdds::default();
    for &Pool {
        chance,
        dice,
        chooser,
    } in pools.iter()
    {
        let result = odds(&BlockDice {
            dice,
            chooser,
            reroll,
            faces,
        });
        expected.strip += chance * result.strip;
        expected.knockdown += chance * result.knockdown;
        expected.attacker_down += chance * result.attacker_down;
    }
    expected
}

#[must_use]
pub fn expected_block(roll: &BlockRoll) -> BlockOdds {
    expected_block_with(roll, block_odds)
}

#[must_use]
pub fn projected_block(board: &Board, matchup: &Matchup, stage: BlockStage) -> BlockOdds {
    let Matchup {
        attacker, defender, ..
    } = *matchup;
    let home = |player: &Player| player.at.unwrap_or(NOWHERE);
    let strength = block_strengths(
        board,
        Contact {
            attacker: Placed {
                player: attacker,
                at: home(attacker),
            },
            defender: Placed {
                player: defender,
                at: home(defender),
            },
            active_team: attacker.team,
        },
    );
    let can_reroll = team_reroll_available(board.game, attacker.team);
    expected_block(&BlockRoll {
        pools: block_pools(matchup, strength, stage),
        reroll: if can_reroll {
            team_reroll_works(attacker)
        } else {
            0.0
        },
        faces: block_faces(board, matchup),
    })
}
