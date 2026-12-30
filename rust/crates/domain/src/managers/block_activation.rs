use alloc::{boxed::Box, format, vec::Vec};

use crate::{
    events::{Event, PlayerMoved, SkillTriggered},
    game::{Flow, Match, Task, fault},
    ids::PlayerId,
    managers::{
        block_manager_base::{is_ball_and_chain, is_blitz_block, is_multiple_blocker},
        block_operations::{FollowUp, crowd_surf_follow_up, finish_block, forced_follow_up},
        block_roll::{analyze_now, start_block},
        push_chain::FollowUpStep,
    },
    operations::{
        bounce_operation::ball_placed,
        in_order_operation::drive_over,
        pile_driver_operation::{PileDriver, pile_driver},
    },
    rules::{
        balls::{ball_at, place_ball},
        pitch_squares::is_standable_square,
    },
    skill::Skill,
    square::Square,
    state::{
        blocks::{MultipleBlockState, PushChain, PushLink},
        player::Player,
        questions::ReactionQuestion,
        words::{Action, ConditionKind, Status},
    },
    table::Table,
    variants::Format,
};

const BEFORE_FRENZY_MOVE_MS: u32 = 300;
const AFTER_FRENZY_MOVE_MS: u32 = 450;
const MULTIPLE_BLOCK_PENALTY: i8 = 2;

fn are_standing_neighbours(m: &Match, attacker: PlayerId, defender: PlayerId) -> bool {
    let standing = |player| {
        m.find(player)
            .filter(|player| player.is(Status::Active))
            .and_then(|player| player.at)
    };
    standing(attacker)
        .zip(standing(defender))
        .is_some_and(|(from, to)| from.distance(to) <= 1)
}

fn is_active(m: &Match, player: PlayerId) -> bool {
    m.find(player)
        .is_some_and(|player| player.is(Status::Active))
}

#[must_use]
pub fn hit_and_run_squares(format: &Format, player: &Player, players: &[&Player]) -> Vec<Square> {
    let Some(from) = player.at else {
        return Vec::new();
    };
    let is_clear_of = |other: &Player, square: Square| {
        let is_marking = other.team != player.team && other.is(Status::Active);
        other
            .at
            .is_none_or(|at| at != square && !(is_marking && at.distance(square) <= 1))
    };
    from.around()
        .filter(|&square| {
            is_standable_square(format, square)
                && players.iter().all(|other| is_clear_of(other, square))
        })
        .collect()
}

fn free_squares_of(m: &Match, player: PlayerId) -> Flow<Vec<Square>> {
    let everyone: Vec<&Player> = m.everyone().collect();
    Ok(hit_and_run_squares(&m.format, m.player(player)?, &everyone))
}

pub fn end_block_activation(m: &mut Match, attacker: PlayerId) -> Flow {
    if is_multiple_blocker(m, attacker) {
        return queue_multiple_block_continuation(m, attacker);
    }
    if offer_pile_driver(m, attacker, move |m| end_block_activation(m, attacker))? {
        return Ok(());
    }
    let blocker = m.player(attacker)?;
    let may_run = blocker.is(Status::Active) && blocker.has(Skill::HitAndRun);
    if may_run && !free_squares_of(m, attacker)?.is_empty() {
        return m.add(move |m| resolve_hit_and_run(m, attacker));
    }
    m.finish_activation(attacker)
}

pub fn offer_pile_driver(
    m: &mut Match,
    attacker: PlayerId,
    resume: impl FnOnce(&mut Match) -> Flow + 'static,
) -> Flow<bool> {
    if is_multiple_blocker(m, attacker) {
        return Ok(false);
    }
    let target = m.blocks.pile_driver_targets.get(attacker).copied();
    m.blocks.pile_driver_targets.remove(attacker);
    let Some(defender) = target.filter(|_| is_active(m, attacker)) else {
        return Ok(false);
    };
    m.add(move |m| {
        pile_driver(
            m,
            PileDriver {
                attacker,
                defender,
                resume: Box::new(resume),
            },
        )
    })?;
    Ok(true)
}

fn multiple_block_refusal(
    m: &Match,
    attacker: PlayerId,
    defenders: [PlayerId; 2],
) -> Flow<Option<&'static str>> {
    let blocker = m.player(attacker)?;
    let [first, second] = defenders;
    if !blocker.is(Status::Active) {
        return Ok(Some("illegal-multiple-block:attacker"));
    }
    if !blocker.has(Skill::MultipleBlock) {
        return Ok(Some("illegal-multiple-block:skill"));
    }
    if first == second {
        return Ok(Some("illegal-multiple-block:duplicate-target"));
    }
    for defender in defenders {
        let target = m.player(defender)?;
        let is_beside = blocker
            .at
            .zip(target.at)
            .is_some_and(|(from, to)| from.is_beside(to));
        if target.team == blocker.team || !target.is(Status::Active) || !is_beside {
            return Ok(Some("illegal-multiple-block:targets"));
        }
    }
    let is_declared = m.active.as_ref().is_some_and(|active| {
        active.player == attacker && active.action == Some(Action::MultipleBlock)
    });
    Ok((!is_declared).then_some("multiple-block-not-declared"))
}

fn multiple_block_state(
    m: &Match,
    attacker: PlayerId,
    defenders: [PlayerId; 2],
) -> Flow<MultipleBlockState> {
    let mut analyses = Table::default();
    for defender in defenders {
        analyses.set(defender, analyze_now(m, attacker, defender)?);
    }
    Ok(MultipleBlockState {
        attacker,
        defenders,
        next_index: 1,
        original_strength: m.player(attacker)?.stats.st,
        continuation_queued: false,
        analyses,
        board: m.everyone().cloned().collect(),
        pile_driver_targets: Vec::new(),
    })
}

pub fn start_multiple_block(m: &mut Match, attacker: PlayerId, defenders: [PlayerId; 2]) -> Flow {
    if let Some(refusal) = multiple_block_refusal(m, attacker, defenders)? {
        return fault(refusal);
    }
    let original_strength = m.player(attacker)?.stats.st;
    m.player_mut(attacker)?.stats.st = original_strength
        .saturating_sub(MULTIPLE_BLOCK_PENALTY)
        .max(1);
    let state = multiple_block_state(m, attacker, defenders)?;
    m.blocks.multiple_block = Some(MultipleBlockState {
        original_strength,
        ..state
    });
    let effect = "Multiple Block: two Blocks at -2 Strength with no Follow-up";
    m.emit(Event::SkillTriggered(SkillTriggered::of(
        attacker,
        Skill::MultipleBlock,
        effect,
    )))?;
    let [first, _] = defenders;
    start_block(m, attacker, first)
}

pub(crate) fn queue_multiple_block_continuation(m: &mut Match, attacker: PlayerId) -> Flow {
    let state = m.blocks.multiple_block.as_mut();
    let Some(state) =
        state.filter(|state| state.attacker == attacker && !state.continuation_queued)
    else {
        return Ok(());
    };
    state.continuation_queued = true;
    m.add(move |m| continue_multiple_block(m, attacker))
}

pub(crate) fn continue_multiple_block_after(
    m: &mut Match,
    attacker: PlayerId,
    first: Task,
) -> Task {
    let state = m.blocks.multiple_block.as_mut();
    let Some(state) =
        state.filter(|state| state.attacker == attacker && !state.continuation_queued)
    else {
        return first;
    };
    state.continuation_queued = true;
    Box::new(move |m| {
        first(m)?;
        m.add(move |m| continue_multiple_block(m, attacker))
    })
}

fn next_defender(m: &Match, attacker: PlayerId) -> Option<PlayerId> {
    let is_placed = |player: PlayerId| {
        is_active(m, player) && m.find(player).is_some_and(|player| player.at.is_some())
    };
    let state = m.blocks.multiple_block.as_ref()?;
    let next = state.defenders.get(state.next_index).copied()?;
    let can_block = !drive_over(m.phase) && is_placed(attacker) && is_placed(next);
    can_block.then_some(next)
}

fn continue_multiple_block(m: &mut Match, attacker: PlayerId) -> Flow {
    let knocked_down = m.blocks.pile_driver_targets.get(attacker).copied();
    let Some(state) = m
        .blocks
        .multiple_block
        .as_mut()
        .filter(|state| state.attacker == attacker)
    else {
        return Ok(());
    };
    state.continuation_queued = false;
    state.pile_driver_targets.extend(knocked_down);
    m.blocks.pile_driver_targets.remove(attacker);
    if let Some(next) = next_defender(m, attacker) {
        if let Some(state) = &mut m.blocks.multiple_block {
            state.next_index = state.next_index.saturating_add(1);
        }
        return start_block(m, attacker, next);
    }
    let Some(state) = m.blocks.multiple_block.take() else {
        return Ok(());
    };
    m.player_mut(attacker)?.stats.st = state.original_strength;
    if drive_over(m.phase) {
        return Ok(());
    }
    offer_next_pile_driver(m, attacker, state.pile_driver_targets)
}

fn offer_next_pile_driver(m: &mut Match, attacker: PlayerId, targets: Vec<PlayerId>) -> Flow {
    let mut targets = targets.into_iter();
    if let Some(target) = targets.next() {
        m.blocks.pile_driver_targets.set(attacker, target);
        let later: Vec<PlayerId> = targets.collect();
        if offer_pile_driver(m, attacker, move |m| {
            offer_next_pile_driver(m, attacker, later)
        })? {
            return Ok(());
        }
    }
    m.finish_activation(attacker)
}

pub(crate) struct Vacated {
    pub(crate) square: Square,
    pub(crate) settle: Task,
}

#[derive(Clone, Copy, PartialEq, Eq)]
pub(crate) enum FrenzyTarget {
    Standing,
    Down,
}

#[derive(Clone, Copy)]
pub(crate) struct Frenzy {
    pub(crate) attacker: PlayerId,
    pub(crate) defender: PlayerId,
    pub(crate) target: FrenzyTarget,
}

pub(crate) fn frenzy(m: &mut Match, op: Frenzy, vacated: Option<Vacated>) -> Flow {
    if drive_over(m.phase) {
        return Ok(());
    }
    if let Some(Vacated { square, settle }) = vacated {
        m.wait(BEFORE_FRENZY_MOVE_MS);
        m.follow_up_push(op.attacker, square)?;
        settle(m)?;
        m.wait(AFTER_FRENZY_MOVE_MS);
    }
    m.add(move |m| second_block(m, op))
}

fn second_block(m: &mut Match, op: Frenzy) -> Flow {
    let is_distracted = m
        .player(op.attacker)?
        .has_condition(ConditionKind::Distracted);
    if drive_over(m.phase) || m.turns.turnover || is_distracted {
        return Ok(());
    }
    frenzy_second_block(m, op)
}

fn frenzy_second_block(m: &mut Match, op: Frenzy) -> Flow {
    let Frenzy {
        attacker,
        defender,
        target,
    } = op;
    if target == FrenzyTarget::Down || !are_standing_neighbours(m, attacker, defender) {
        return m.finish_block_activation(attacker);
    }
    if is_blitz_block(m, attacker) && !m.charge_blitz_block_square(attacker)? {
        if is_active(m, attacker) {
            return m.finish_activation(attacker);
        }
        return Ok(());
    }
    m.blocks.frenzy_extra_for = Some(attacker);
    let effect = format!("Frenzy: blocks {} again", m.player(defender)?.name());
    m.emit(Event::SkillTriggered(SkillTriggered::of(
        attacker,
        Skill::Frenzy,
        effect,
    )))?;
    start_block(m, attacker, defender)
}

pub(crate) fn crowd_surf_step(m: &Match, chain: &PushChain) -> FollowUpStep {
    if is_multiple_blocker(m, chain.attacker) {
        FollowUpStep::None
    } else if chain.force_follow_up || is_ball_and_chain(m, chain.attacker) {
        FollowUpStep::Forced
    } else {
        FollowUpStep::Asked
    }
}

pub(crate) fn follow_up_crowd_surf(m: &mut Match, chain: &PushChain, vacated: Vacated) -> Flow {
    let attacker = chain.attacker;
    let Vacated {
        square: target,
        settle,
    } = vacated;
    match crowd_surf_step(m, chain) {
        FollowUpStep::None => queue_multiple_block_continuation(m, attacker),
        FollowUpStep::Forced => {
            m.add(move |m| forced_follow_up(m, &FollowUp { attacker, target }, settle))?;
            finish_block(m, attacker)
        }
        FollowUpStep::Asked => {
            m.add(move |m| crowd_surf_follow_up(m, &FollowUp { attacker, target }))
        }
    }
}

pub(crate) fn end_pushed_block(
    m: &mut Match,
    chain: &PushChain,
    (first, settle): (PushLink, Task),
) -> Flow {
    let attacker = chain.attacker;
    if chain.frenzy {
        let target = if chain.knock_down_defender {
            FrenzyTarget::Down
        } else {
            FrenzyTarget::Standing
        };
        let op = Frenzy {
            attacker,
            defender: first.player,
            target,
        };
        return m.add(move |m| {
            frenzy(
                m,
                op,
                Some(Vacated {
                    square: first.from,
                    settle,
                }),
            )
        });
    }
    if chain.force_follow_up {
        m.add(move |m| {
            forced_follow_up(
                m,
                &FollowUp {
                    attacker,
                    target: first.from,
                },
                settle,
            )
        })?;
        return finish_block(m, attacker);
    }
    if !chain.prevent_follow_up {
        return Ok(());
    }
    if is_multiple_blocker(m, attacker) {
        queue_multiple_block_continuation(m, attacker)
    } else {
        finish_block(m, attacker)
    }
}

pub fn resolve_hit_and_run(m: &mut Match, attacker: PlayerId) -> Flow {
    let runner = m.player(attacker)?;
    let prompt = format!(
        "{} may Hit and Run one free square — use it?",
        runner.name()
    );
    let question = ReactionQuestion::of(runner, Skill::HitAndRun, prompt);
    let square = free_squares_of(m, attacker)?
        .first()
        .copied()
        .filter(|_| is_active(m, attacker));
    let Some(square) = square else {
        return m.finish_activation(attacker);
    };
    if m.accepts(question)? {
        free_move(m, attacker, square)?;
        let effect = "Hit and Run: one free square";
        m.emit(Event::SkillTriggered(SkillTriggered::of(
            attacker,
            Skill::HitAndRun,
            effect,
        )))?;
    }
    m.finish_activation(attacker)
}

pub(crate) fn walk_with_ball(m: &mut Match, player: PlayerId, to: Square) -> Flow<bool> {
    let Some(from) = m.player_mut(player)?.at.replace(to) else {
        return Ok(false);
    };
    let path = Vec::from([from, to]);
    let moved = PlayerMoved::along(player, (from, to), path.clone());
    let Some(ball) = ball_at(m, from) else {
        m.emit(Event::PlayerMoved(moved))?;
        return Ok(false);
    };
    place_ball(m, ball, Some(to))?;
    m.emit(ball_placed(to))?;
    m.emit(Event::PlayerMoved(PlayerMoved {
        ball_from: Some(from),
        ball_path: Some(path),
        ..moved
    }))?;
    Ok(true)
}

fn free_move(m: &mut Match, player: PlayerId, to: Square) -> Flow {
    walk_with_ball(m, player, to)?;
    m.check_for_touchdown(player).map(|_| ())
}
