use alloc::{string::String, vec::Vec};

use crate::{
    events::{DecisionResolved, Event},
    game::{Flow, Match, fault},
    ids::PlayerId,
    inducements::match_inducements::trapdoor_opens,
    kickoff::{drive_effects::with_drive_modifiers, kick_record::kickoff_turn_of},
    managers::{
        block_activation::{start_multiple_block, walk_with_ball},
        block_manager, block_push_chain,
        block_roll::{self, start_block},
        movement_manager::stand_up,
    },
    operations::{
        crowd_injury_operation::{CrowdFall, CrowdInjury, Trapdoor, fall_while_walking},
        in_order_operation::{from_rest, leave_queued},
    },
    rules::turn_spend::outside_target,
    service::{
        activation::{cannot_act_now, has_player_acted},
        rush::{RushAttempt, rush_succeeds, trip_on_the_rush},
    },
    skills::{
        contexts::FollowUpContext,
        folds::{Involved, adjacent_standing, fold_follow_up, gather_participants},
        movement::move_allowance,
    },
    square::Square,
    state::{
        moves::BlockPair,
        turn::Active,
        words::{Action, BlockFace, Status},
    },
};

pub use crate::managers::block_roll::RollBlockDiceArgs;

pub fn force_block(m: &mut Match, attacker: PlayerId, defender: PlayerId) -> Flow {
    if m.active
        .as_ref()
        .is_none_or(|active| active.player != attacker)
    {
        return Ok(());
    }
    m.active = Some(Active {
        committed: Some(true),
        forced_block: Some(true),
        ..Active::new(attacker, Some(Action::Block))
    });
    if m.player(attacker)?.is(Status::Prone) {
        stand_up(m, attacker)?;
        if has_player_acted(m, attacker) {
            return Ok(());
        }
    }
    block_manager::preview_block(m, attacker, defender)?;
    start_block(m, attacker, defender)
}

pub fn multiple_block(m: &mut Match, attacker: PlayerId, defenders: [PlayerId; 2]) -> Flow {
    if cannot_act_now(m, attacker) {
        return Ok(());
    }
    if kickoff_turn_of(m).is_some() {
        return fault("player-not-in-kickoff-turn");
    }
    start_multiple_block(m, attacker, defenders)
}

fn may_declare_block(m: &Match, attacker: PlayerId) -> bool {
    let declared = m.active_as(attacker);
    let is_open = declared.is_some_and(|active| {
        let is_spent =
            active.action == Some(Action::Blitz) && active.blitz_block_used == Some(true);
        matches!(active.action, Some(Action::Block | Action::Blitz))
            && active.block_replacement.is_none()
            && active.forced_block != Some(true)
            && !is_spent
    });
    is_open && !cannot_act_now(m, attacker)
}

fn block_refusal(m: &Match, attacker: PlayerId, defender: PlayerId) -> Flow<Option<&'static str>> {
    if !may_declare_block(m, attacker) {
        return Ok(Some("No normal Block is available for this declaration."));
    }
    let (blocker, target) = (m.player(attacker)?, m.player(defender)?);
    if !blocker.is(Status::Active) {
        return Ok(Some("A prone or stunned player cannot block!"));
    }
    if target.team == blocker.team || !target.is(Status::Active) {
        return Ok(Some("Only a Standing opponent can be Blocked."));
    }
    let is_outside = outside_target(m.active.as_ref(), target.team);
    Ok(is_outside.then_some("This Blitz was declared against another team."))
}

pub fn roll_block_dice(m: &mut Match, args: RollBlockDiceArgs) -> Flow {
    let attacker = args.attacker;
    if let Some(refusal) = block_refusal(m, attacker, args.defender)? {
        m.emit(Event::Notification(refusal.into()))?;
        return m.emit(Event::BlockRollCancelled);
    }
    m.commit_action(attacker)?;
    let is_blitz = m
        .active
        .as_ref()
        .is_some_and(|active| active.player == attacker && active.action == Some(Action::Blitz));
    if is_blitz {
        if !charge_blitz_block_square(m, attacker)? {
            return Ok(());
        }
        mark_blitz_block_used(m);
    }
    block_roll::roll_block_dice(m, args)
}

pub(crate) fn mark_blitz_block_used(m: &mut Match) {
    if let Some(active) = &mut m.active {
        active.blitz_block_used = Some(true);
    }
}

pub fn charge_blitz_block_square(m: &mut Match, attacker: PlayerId) -> Flow<bool> {
    let used = m.turn.movement_used.count(attacker).saturating_add(1);
    let effective = with_drive_modifiers(m, m.player(attacker)?);
    let (allowance, ma) = (move_allowance(&effective), i32::from(effective.stats.ma));
    if used > allowance {
        m.emit(Event::Notification(
            "No movement left to make the Blitz block!".into(),
        ))?;
        m.emit(Event::BlockRollCancelled)?;
        return Ok(false);
    }
    m.turn.movement_used.set(attacker, used);
    if used <= ma
        || rush_succeeds(
            m,
            RushAttempt {
                attacker,
                rush: used.saturating_sub(ma),
                team: None,
            },
        )?
    {
        return Ok(true);
    }
    from_rest(m, |m| {
        trip_on_the_rush(m, attacker)?;
        m.emit(Event::BlockRollCancelled)?;
        m.trigger_turnover("Failed Rush on Blitz block")
    })?;
    Ok(false)
}

pub fn resolve_block(m: &mut Match, pair: BlockPair, result: BlockFace) -> Flow {
    let word = Some(result.word().into());
    m.emit(Event::DecisionResolved(DecisionResolved {
        kind: "block-dice".into(),
        result: word,
    }))?;
    block_manager::resolve_block(m, pair, result)
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ExecutePushArgs {
    pub attacker: PlayerId,
    pub defender: PlayerId,
    pub direction: Square,
    pub result: String,
}

pub fn execute_push(m: &mut Match, args: ExecutePushArgs) -> Flow {
    let ExecutePushArgs {
        attacker,
        defender,
        direction,
        result,
    } = args;
    m.emit(Event::DecisionResolved(DecisionResolved {
        kind: "push-direction".into(),
        result: None,
    }))?;
    let result = BlockFace::from_word(&result).unwrap_or(BlockFace::Push);
    block_push_chain::execute_push(
        m,
        block_push_chain::ExecutePushArgs {
            attacker,
            defender,
            direction,
            result,
        },
    )
}

pub fn follow_up_push(m: &mut Match, attacker: PlayerId, target: Square) -> Flow {
    let Some(from) = m.player(attacker)?.at else {
        return Ok(());
    };
    let mut ctx = FollowUpContext {
        attacker,
        target_square: target,
        triggers: Vec::new(),
    };
    let participants = gather_participants(
        m,
        Involved {
            actor: attacker,
            target: None,
            others: &adjacent_standing(m, from),
        },
    );
    fold_follow_up(m, &participants, &mut ctx)?;
    m.announce(ctx.triggers)?;
    let carried_ball = walk_with_ball(m, attacker, target)?;
    leave_queued(m, |m| {
        if trapdoor_opens(m, attacker, target)? {
            return fall_through_follow_up(m, attacker, (target, Trapdoor { carried_ball }));
        }
        m.check_for_touchdown(attacker).map(|_| ())
    })
}

fn fall_through_follow_up(
    m: &mut Match,
    player: PlayerId,
    (exit_square, trapdoor): (Square, Trapdoor),
) -> Flow {
    let fallen = m.player_mut(player)?;
    fallen.at = None;
    let is_own = Some(fallen.team) == m.active_team;
    let fall = CrowdFall {
        trapdoor: Some(trapdoor),
        ..CrowdFall::default()
    };
    let turnover = is_own.then_some("Fell through a Trapdoor");
    fall_while_walking(
        m,
        CrowdInjury {
            player,
            exit_square,
            fall,
        },
        turnover,
    )
}
