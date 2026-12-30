use alloc::{boxed::Box, vec::Vec};

use crate::{
    events::{BlockAnalysis, BlockDialog, BlockResultChosen, Event, ShownBlockAnalysis},
    game::{Flow, Match, Task},
    ids::PlayerId,
    managers::{
        block_activation::{
            continue_multiple_block_after, end_block_activation, queue_multiple_block_continuation,
        },
        block_manager_base::{
            drop_carrier_ball, is_blitz_block, is_multiple_blocker, is_on_ball, knock_down_target,
        },
        block_push_chain::{Push, begin_push},
        block_roll::{
            RollBlockDiceArgs, analyze_now, apply_owed_assist, roll_block_dice, start_block,
        },
        block_steps::both_down_rolls,
        push_chain::is_pow,
    },
    operations::{
        armour_operation::{Armour, armour},
        in_order_operation::{from_rest, queue_in_order},
        knock_down::fall_prone,
    },
    rules::steady_footing::steady_footing_saves,
    skill::Skill,
    skills::{contexts::BlockResultContext, folds::fold_block_result},
    state::{
        moves::BlockPair,
        player::Player,
        words::{BlockFace, Status},
    },
    validators::block_validator::block_dice_for_strength,
};

pub use crate::managers::{
    block_rerolls::{
        brawler_reroll_block_die, keep_block_dice, pro_reroll_block_die, team_reroll_block,
        veteran_reroll_block,
    },
    dump_off::dump_off_target,
};

pub fn preview_block(m: &mut Match, attacker: PlayerId, defender: PlayerId) -> Flow {
    let team = m.player(attacker)?.team;
    let mut analysis = analyze_now(m, attacker, defender)?;
    apply_owed_assist(m, team, &mut analysis);
    show_block_dialog(m, BlockPair { attacker, defender }, analysis)
}

fn shown_players(m: &Match, assists: Vec<PlayerId>) -> Vec<Player> {
    assists
        .into_iter()
        .filter_map(|assister| m.find(assister).cloned())
        .collect()
}

fn show_block_dialog(m: &mut Match, pair: BlockPair, analysis: BlockAnalysis) -> Flow {
    let BlockPair { attacker, defender } = pair;
    let analysis = ShownBlockAnalysis {
        dice_count: analysis.dice_count,
        is_uphill: analysis.is_uphill,
        attacker_st: analysis.attacker_st,
        defender_st: analysis.defender_st,
        barricade_cover: analysis.barricade_cover,
        attacker_assists: shown_players(m, analysis.attacker_assists),
        defender_assists: shown_players(m, analysis.defender_assists),
    };
    m.emit(Event::BlockDialog(BlockDialog {
        attacker,
        defender,
        analysis,
    }))
}

fn block_result_context(m: &Match, pair: BlockPair, result: BlockFace) -> BlockResultContext {
    let BlockPair { attacker, defender } = pair;
    let is_both_down = result == BlockFace::BothDown;
    BlockResultContext {
        attacker,
        defender,
        result,
        is_blitz: is_blitz_block(m, attacker),
        attacker_knocked_down: is_both_down,
        defender_knocked_down: is_both_down || is_pow(result),
        placed_prone: false,
        treat_as_push: false,
        suppress_reactions: false,
        saboteur_exploded: false,
        triggers: Vec::new(),
    }
}

fn folded_result(m: &mut Match, pair: BlockPair, result: BlockFace) -> Flow<BlockResultContext> {
    let mut ctx = block_result_context(m, pair, result);
    fold_block_result(m, &mut ctx)?;
    m.announce(core::mem::take(&mut ctx.triggers))?;
    Ok(ctx)
}

pub fn resolve_block(m: &mut Match, pair: BlockPair, result: BlockFace) -> Flow {
    from_rest(m, |m| settle_result(m, pair, result))
}

fn settle_result(m: &mut Match, pair: BlockPair, result: BlockFace) -> Flow {
    let BlockPair { attacker, defender } = pair;
    m.blocks.pending_roll = None;
    m.emit(Event::BlockResultChosen(BlockResultChosen {
        attacker,
        defender,
    }))?;
    let is_frenzy_extra = m.blocks.frenzy_extra_for == Some(attacker);
    match result {
        BlockFace::Skull => handle_skull(m, attacker)?,
        BlockFace::BothDown => handle_both_down(m, pair)?,
        BlockFace::Push | BlockFace::Pow | BlockFace::PowDodge => handle_push(m, pair, result)?,
    }
    let is_down = !m.player(attacker)?.is(Status::Active);
    if is_down && is_multiple_blocker(m, attacker) && m.blocks.chain.is_none() {
        queue_multiple_block_continuation(m, attacker)?;
    }
    if is_frenzy_extra {
        m.blocks.frenzy_extra_for = None;
    }
    Ok(())
}

fn handle_push(m: &mut Match, pair: BlockPair, result: BlockFace) -> Flow {
    let BlockPair { attacker, defender } = pair;
    let ctx = folded_result(m, pair, result)?;
    if ctx.saboteur_exploded {
        return explode_saboteur(m, pair);
    }
    begin_push(
        m,
        Push {
            attacker,
            defender,
            result,
            knock_down: ctx.defender_knocked_down,
        },
    )
}

pub fn start_ball_and_chain_block(m: &mut Match, attacker: PlayerId, defender: PlayerId) -> Flow {
    let (blocker, target) = (m.player(attacker)?, m.player(defender)?);
    if blocker.team != target.team {
        preview_block(m, attacker, defender)?;
        return start_block(m, attacker, defender);
    }
    let (attacker_st, defender_st) = (i32::from(blocker.stats.st), i32::from(target.stats.st));
    let dice_count = block_dice_for_strength(attacker_st, defender_st).dice_count;
    let analysis = BlockAnalysis {
        dice_count,
        is_uphill: false,
        attacker_st,
        defender_st,
        barricade_cover: false,
        attacker_assists: Vec::new(),
        defender_assists: Vec::new(),
    };
    show_block_dialog(m, BlockPair { attacker, defender }, analysis)?;
    roll_block_dice(
        m,
        RollBlockDiceArgs {
            attacker,
            defender,
            num_dice: dice_count,
            is_attacker_choice: true,
        },
    )
}

fn explode_saboteur(m: &mut Match, pair: BlockPair) -> Flow {
    let BlockPair { attacker, defender } = pair;
    fall_prone(m, attacker)?;
    m.emit_status(defender)?;
    let attacker_had_ball = is_on_ball(m, attacker);
    let operations = attacker_fall(m, attacker)?;
    queue_in_order(m, operations)?;
    if attacker_had_ball {
        m.trigger_turnover("Ball carrier hit by Saboteur")?;
    }
    end_block_activation(m, attacker)
}

fn handle_skull(m: &mut Match, attacker: PlayerId) -> Flow {
    if steady_footing_saves(m, attacker)? {
        return m.finish_block_activation(attacker);
    }
    fall_prone(m, attacker)?;
    let operations = attacker_fall(m, attacker)?;
    queue_falls(m, attacker, operations)?;
    m.trigger_turnover("Attacker Down (Skull)")
}

fn attacker_fall(m: &mut Match, attacker: PlayerId) -> Flow<Vec<Task>> {
    let had_ball = is_on_ball(m, attacker);
    let mut operations: Vec<Task> = Vec::from([armour_task(attacker)]);
    if had_ball {
        operations.extend(drop_carrier_ball(m, attacker)?);
    }
    Ok(operations)
}

fn queue_falls(m: &mut Match, attacker: PlayerId, operations: Vec<Task>) -> Flow {
    if m.player(attacker)?.is(Status::Active) {
        return queue_in_order(m, operations);
    }
    let mut operations = operations.into_iter();
    let first = operations
        .next()
        .map(|first| continue_multiple_block_after(m, attacker, first));
    queue_in_order(m, first.into_iter().chain(operations).collect())
}

fn armour_task(player: PlayerId) -> Task {
    Box::new(move |m| armour(m, Armour::of(player)))
}

fn handle_both_down(m: &mut Match, pair: BlockPair) -> Flow {
    let BlockPair { attacker, defender } = pair;
    let mut ctx = folded_result(m, pair, BlockFace::BothDown)?;
    if ctx.treat_as_push && !ctx.placed_prone {
        return begin_push(
            m,
            Push {
                attacker,
                defender,
                result: BlockFace::Push,
                knock_down: false,
            },
        );
    }
    if !ctx.placed_prone && ctx.attacker_knocked_down && steady_footing_saves(m, attacker)? {
        ctx.attacker_knocked_down = false;
    }
    resolve_both_down(m, &ctx)
}

fn fall_together(m: &mut Match, ctx: &BlockResultContext) -> Flow {
    let BlockResultContext {
        attacker, defender, ..
    } = *ctx;
    if ctx.placed_prone {
        for player in [attacker, defender] {
            m.player_mut(player)?.status = Status::Prone;
            m.emit_status(player)?;
        }
        return Ok(());
    }
    if ctx.attacker_knocked_down {
        fall_prone(m, attacker)?;
    }
    if ctx.defender_knocked_down {
        knock_down_target(m, defender)?;
        if m.player(attacker)?.has(Skill::PileDriver) {
            m.blocks.pile_driver_targets.set(attacker, defender);
        }
    }
    Ok(())
}

fn resolve_both_down(m: &mut Match, ctx: &BlockResultContext) -> Flow {
    let attacker_had_ball = is_on_ball(m, ctx.attacker);
    fall_together(m, ctx)?;
    queue_both_down(m, ctx)?;
    end_both_down(
        m,
        ctx,
        attacker_had_ball.then_some("Ball carrier placed prone"),
    )
}

fn queue_both_down(m: &mut Match, ctx: &BlockResultContext) -> Flow {
    let falls = [
        (ctx.defender, ctx.defender_knocked_down),
        (ctx.attacker, ctx.attacker_knocked_down),
    ];
    let mut drops: Vec<Task> = Vec::new();
    for (player, is_down) in falls {
        if is_down && is_on_ball(m, player) {
            drops.extend(drop_carrier_ball(m, player)?);
        }
    }
    let mut operations = both_down_rolls(m, ctx)?;
    operations.append(&mut drops);
    if operations.is_empty() {
        Ok(())
    } else {
        queue_falls(m, ctx.attacker, operations)
    }
}

fn end_both_down(m: &mut Match, ctx: &BlockResultContext, lost_ball: Option<&str>) -> Flow {
    if !ctx.attacker_knocked_down {
        return m.finish_block_activation(ctx.attacker);
    }
    if !ctx.placed_prone {
        return m.trigger_turnover("Both Down");
    }
    match lost_ball {
        Some(reason) => m.trigger_turnover(reason),
        None => m.finish_activation(ctx.attacker),
    }
}
