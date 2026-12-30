use alloc::{boxed::Box, vec::Vec};

use crate::{
    events::{BlockAnalysis, BlockRollData},
    game::{Flow, Match, Task},
    operations::{
        armour_operation::{Armour, armour},
        injury_operation::{Injury, injury},
    },
    skill::Skill,
    skills::contexts::{BlockDeclaredContext, BlockResultContext},
    state::questions::ChoiceStage,
    validators::block_validator::{BlockDiceCount, block_dice_for_strength},
};

pub(crate) fn recompute_block_dice(ctx: &mut BlockDeclaredContext, analysis: &BlockAnalysis) {
    if ctx.attacker_strength == analysis.attacker_st
        && ctx.defender_strength == analysis.defender_st
    {
        return;
    }
    let BlockDiceCount {
        dice_count,
        is_uphill,
    } = block_dice_for_strength(ctx.attacker_strength, ctx.defender_strength);
    ctx.dice_count = dice_count;
    ctx.is_attacker_choice = !is_uphill;
}

pub(crate) fn block_choice_stage(roll: &BlockRollData) -> ChoiceStage {
    let offers = [
        roll.team_reroll_available,
        roll.pro_available,
        roll.brawler_available,
        roll.veteran_reroll_available,
    ];
    if !roll.is_attacker_choice && offers.contains(&Some(true)) {
        ChoiceStage::AttackerReroll
    } else {
        ChoiceStage::Pick
    }
}

pub(crate) fn both_down_rolls(m: &Match, ctx: &BlockResultContext) -> Flow<Vec<Task>> {
    let BlockResultContext {
        attacker, defender, ..
    } = *ctx;
    let mut rolls: Vec<Task> = Vec::new();
    if !ctx.placed_prone {
        if ctx.defender_knocked_down {
            rolls.push(Box::new(move |m| armour(m, Armour::by(defender, attacker))));
        }
        if ctx.attacker_knocked_down {
            rolls.push(Box::new(move |m| armour(m, Armour::by(attacker, defender))));
        }
        return Ok(rolls);
    }
    for player in [defender, attacker] {
        if m.player(player)?.has(Skill::BallAndChain) {
            let hurt = Injury {
                stunned_is_knocked_out: true,
                ..Injury::of(player)
            };
            rolls.push(Box::new(move |m| injury(m, hurt)));
        }
    }
    Ok(rolls)
}
