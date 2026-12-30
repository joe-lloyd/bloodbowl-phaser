use alloc::vec::Vec;

use crate::{
    events::{BlockAnalysis, BlockRollData, Event, PlayerMoved, RerollUsed},
    game::{Flow, Match},
    ids::{PlayerId, TeamId},
    json::Json,
    kickoff::drive_effects::{consume_offensive_assist, offensive_assist_bonus},
    managers::{
        block_manager_base::{is_ball_and_chain, is_blitz_block, is_multiple_blocker},
        block_rerolls::offer_block_rerolls,
        block_steps::{block_choice_stage, recompute_block_dice},
        dump_off::offer_dump_off,
    },
    operations::lend_assists::{LendAssistsArgs, lend_assists},
    skills::{
        contexts::{BlockDeclaredContext, BlockDiceRolledContext, DiceReroll},
        folds::{block_participants, fold_block_declared, fold_block_dice_rolled},
    },
    square::Square,
    state::{
        player::Player,
        questions::{AssistAction, BlockDie, RerollSource},
        words::ConditionKind,
    },
    validators::{
        assist_validator::{AssistContact, contact_assist_triggers},
        block_validator::{
            AnalyzeBlockArgs, BlockDiceCount, analyze_block as analyze, block_dice_for_strength,
        },
        cross_assists::{lent_count, with_lent},
    },
};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct RollBlockDiceArgs {
    pub attacker: PlayerId,
    pub defender: PlayerId,
    pub num_dice: i32,
    pub is_attacker_choice: bool,
}

fn owed_assist_bonus(m: &Match, team: TeamId) -> i32 {
    let turn = if m.turn.team == Some(team) {
        m.turn.number
    } else {
        -1
    };
    offensive_assist_bonus(m, team, turn)
}

pub(crate) fn apply_owed_assist(m: &Match, team: TeamId, analysis: &mut BlockAnalysis) -> bool {
    if owed_assist_bonus(m, team) == 0 {
        return false;
    }
    analysis.attacker_st = analysis.attacker_st.saturating_add(1);
    let BlockDiceCount {
        dice_count,
        is_uphill,
    } = block_dice_for_strength(analysis.attacker_st, analysis.defender_st);
    analysis.dice_count = dice_count;
    analysis.is_uphill = is_uphill;
    true
}

pub(crate) fn analyze_now(
    m: &Match,
    attacker: PlayerId,
    defender: PlayerId,
) -> Flow<BlockAnalysis> {
    let all_players: Vec<&Player> = m.everyone().collect();
    let args = AnalyzeBlockArgs {
        attacker: m.player(attacker)?,
        defender: m.player(defender)?,
        all_players: &all_players,
        active_team: m.active_team,
    };
    Ok(analyze(&m.format, &args))
}

fn analyze_block(m: &Match, attacker: PlayerId, defender: PlayerId) -> Flow<BlockAnalysis> {
    let multiple = m
        .blocks
        .multiple_block
        .as_ref()
        .filter(|state| state.attacker == attacker);
    match multiple.and_then(|state| state.analyses.get(defender)) {
        Some(declared) => Ok(declared.clone()),
        None => analyze_now(m, attacker, defender),
    }
}

pub fn start_block(m: &mut Match, attacker: PlayerId, defender: PlayerId) -> Flow {
    let analysis = analyze_block(m, attacker, defender)?;
    let args = RollBlockDiceArgs {
        attacker,
        defender,
        num_dice: analysis.dice_count,
        is_attacker_choice: !analysis.is_uphill,
    };
    roll_block_dice(m, args)
}

fn cheer_owed_assist(m: &mut Match, attacker: PlayerId, analysis: &mut BlockAnalysis) -> Flow {
    let team = m.player(attacker)?.team;
    if !apply_owed_assist(m, team, analysis) {
        return Ok(());
    }
    consume_offensive_assist(m, team, m.turn.number)?;
    m.emit(Event::Notification(
        "Cheering Fans: +1 Offensive Assist on the first Block!".into(),
    ))
}

fn analysis_with_lent(
    m: &mut Match,
    args: RollBlockDiceArgs,
) -> Flow<(BlockAnalysis, RollBlockDiceArgs)> {
    let RollBlockDiceArgs {
        attacker, defender, ..
    } = args;
    let active_team = m.active_team;
    let lent = lend_assists(
        m,
        LendAssistsArgs {
            attacker,
            defender,
            action: AssistAction::Block,
            active_team,
        },
    )?;
    let mut analysis = with_lent(analyze_block(m, attacker, defender)?, &lent);
    cheer_owed_assist(m, attacker, &mut analysis)?;
    if lent_count(&lent) == 0 {
        return Ok((analysis, args));
    }
    let args = RollBlockDiceArgs {
        num_dice: analysis.dice_count,
        is_attacker_choice: !analysis.is_uphill,
        ..args
    };
    Ok((analysis, args))
}

fn declare(m: &mut Match, args: RollBlockDiceArgs) -> Flow<Option<BlockDeclaredContext>> {
    let (analysis, args) = analysis_with_lent(m, args)?;
    let RollBlockDiceArgs {
        attacker,
        defender,
        num_dice,
        is_attacker_choice,
    } = args;
    let mut ctx = BlockDeclaredContext {
        attacker,
        defender,
        dice_count: num_dice,
        is_attacker_choice,
        attacker_strength: analysis.attacker_st,
        defender_strength: analysis.defender_st,
        is_blitz: is_blitz_block(m, attacker),
        is_ball_and_chain: is_ball_and_chain(m, attacker),
        cancelled: false,
        relocate_defender_to: None,
        triggers: Vec::new(),
    };
    fold_block_declared(m, &block_participants(m, attacker, defender), &mut ctx)?;
    m.announce(core::mem::take(&mut ctx.triggers))?;
    if ctx.cancelled {
        return Ok(None);
    }
    if let Some(to) = ctx.relocate_defender_to {
        relocate_defender(m, &mut ctx, to)?;
    }
    recompute_block_dice(&mut ctx, &analysis);
    announce_counted_assists(m, attacker, defender)?;
    Ok(Some(ctx))
}

fn announce_counted_assists(m: &mut Match, attacker: PlayerId, defender: PlayerId) -> Flow {
    let all_players: Vec<&Player> = m.everyone().collect();
    let triggers = contact_assist_triggers(AssistContact {
        attacker: m.player(attacker)?,
        defender: m.player(defender)?,
        all_players: &all_players,
        action: AssistAction::Block,
        active_team: m.active_team,
    });
    m.announce(triggers)
}

fn analyze_relocated(m: &Match, ctx: &BlockDeclaredContext) -> Flow<BlockAnalysis> {
    let (attacker, defender) = (m.player(ctx.attacker)?, m.player(ctx.defender)?);
    let is_declared = is_multiple_blocker(m, ctx.attacker);
    let declared = m
        .blocks
        .multiple_block
        .iter()
        .filter(|_| is_declared)
        .flat_map(|state| &state.board);
    let board: Vec<&Player> = if is_declared {
        declared
            .map(|player| {
                if player.id == defender.id {
                    defender
                } else {
                    player
                }
            })
            .collect()
    } else {
        m.everyone().collect()
    };
    let args = AnalyzeBlockArgs {
        attacker,
        defender,
        all_players: &board,
        active_team: m.active_team,
    };
    Ok(analyze(&m.format, &args))
}

fn relocate_defender(m: &mut Match, ctx: &mut BlockDeclaredContext, to: Square) -> Flow {
    let defender = ctx.defender;
    let Some(from) = m.player(defender)?.at else {
        return Ok(());
    };
    m.player_mut(defender)?.at = Some(to);
    let moved = PlayerMoved {
        path: None,
        ..PlayerMoved::along(defender, (from, to), Vec::new())
    };
    m.emit(Event::PlayerMoved(moved))?;
    if m.player(defender)?.has_condition(ConditionKind::Chomped) {
        m.player_mut(defender)?
            .remove_condition(ConditionKind::Chomped);
        m.emit_status(defender)?;
    }
    let analysis = analyze_relocated(m, ctx)?;
    ctx.attacker_strength = analysis.attacker_st;
    ctx.defender_strength = analysis.defender_st;
    Ok(())
}

fn dice_team(m: &Match, attacker: PlayerId) -> Flow<Option<TeamId>> {
    let key = &m.player(attacker)?.card.key;
    let prefix = key.split_once('-').map_or(&**key, |(prefix, _)| prefix);
    Ok(m.teams
        .iter()
        .find(|team| *team.card.key == *prefix)
        .map(|team| team.id))
}

fn announce_block_dice_rolled(m: &mut Match, roll: &mut BlockRollData) -> Flow {
    let BlockRollData {
        attacker,
        defender,
        is_attacker_choice,
        ..
    } = *roll;
    let mut ctx = BlockDiceRolledContext {
        attacker,
        defender,
        results: core::mem::take(&mut roll.results),
        is_attacker_choice,
        rerolls: Vec::new(),
        triggers: Vec::new(),
    };
    fold_block_dice_rolled(m, &block_participants(m, attacker, defender), &mut ctx)?;
    m.announce(ctx.triggers)?;
    roll.results = ctx.results;
    for DiceReroll {
        skill,
        before,
        after,
    } in ctx.rerolls
    {
        let labels = |faces: Vec<_>| {
            Json::List(
                faces
                    .into_iter()
                    .map(|face| Json::Text(BlockDie(face).label().into()))
                    .collect(),
            )
        };
        m.emit(Event::RerollUsed(RerollUsed {
            player: attacker,
            source: RerollSource::Skill,
            roll_kind: "block".into(),
            skill: Some(skill),
            before: labels(before),
            after: labels(after),
        }))?;
    }
    Ok(())
}

fn is_dumped_off(m: &mut Match, attacker: PlayerId, defender: PlayerId) -> Flow<bool> {
    let is_opponent = m.player(attacker)?.team != m.player(defender)?.team;
    Ok(is_opponent && !offer_dump_off(m, defender)?)
}

pub fn roll_block_dice(m: &mut Match, args: RollBlockDiceArgs) -> Flow {
    let RollBlockDiceArgs {
        attacker, defender, ..
    } = args;
    m.blocks.pile_driver_targets.remove(attacker);
    if is_dumped_off(m, attacker, defender)? {
        return Ok(());
    }
    let Some(ctx) = declare(m, args)? else {
        m.blocks.frenzy_extra_for = None;
        m.emit(Event::BlockRollCancelled)?;
        return m.finish_activation(attacker);
    };
    let team = dice_team(m, attacker)?;
    let results = m.roll_block_dice(usize::try_from(ctx.dice_count).unwrap_or(0), team)?;
    let mut roll = BlockRollData {
        shown_again: None,
        attacker,
        defender,
        num_dice: ctx.dice_count,
        is_attacker_choice: ctx.is_attacker_choice,
        results,
        selected_result: None,
        choice_stage: None,
        team_reroll_available: None,
        pro_available: None,
        brawler_available: None,
        veteran_reroll_available: None,
    };
    announce_block_dice_rolled(m, &mut roll)?;
    offer_block_rerolls(m, &mut roll)?;
    roll.choice_stage = Some(block_choice_stage(&roll));
    m.blocks.pending_roll = Some(roll.clone());
    m.emit(Event::BlockDiceRolled(roll))
}
