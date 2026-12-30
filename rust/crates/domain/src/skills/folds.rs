use alloc::vec::Vec;

use crate::{
    game::{Flow, Match},
    ids::PlayerId,
    skills::{
        contexts::{
            ActionDeclaredContext, ActivationDeclaredContext, ActivationGate, ArmourBreakContext,
            BlockDeclaredContext, BlockDiceRolledContext, BlockResultContext, CasualtyContext,
            CatchContext, DodgeDeclaredContext, DodgeResolvedContext, FollowUpContext,
            HandoffDeclaredContext, InjuryRollContext, JumpDeclaredContext, PassDeclaredContext,
            PassResultContext, PickupContext, PushContext, RushDeclaredContext, StandUpRollContext,
            TeamRerollGateContext, TurnEndingContext,
        },
        rules::{
            Hook,
            activating::{ACTION_DECLARED, ACTIVATION_DECLARED},
            ball::{CATCH, HANDOFF_DECLARED, PASS_DECLARED, PASS_RESULT, PICKUP},
            blocking::{BLOCK_DECLARED, BLOCK_DICE_ROLLED, BLOCK_RESULT},
            dodging::{DODGE_DECLARED, DODGE_RESOLVED, DODGE_SUCCEEDED},
            injuring::{ARMOUR_BREAK, CASUALTY, INJURY_ROLL},
            jumping::{JUMP_DECLARED, JUMP_RESOLVED, RUSH_DECLARED, STAND_UP_ROLL},
            pushing::PUSH,
            turn::{TEAM_REROLL_GATE, TURN_ENDING},
        },
        skill_in_effect::skill_in_effect,
    },
    square::Square,
    state::{player::Player, words::Action},
};

const FOLLOW_UP: Hook<FollowUpContext> = Hook(&[]);

macro_rules! folds {
    ($($name:ident($context:ty) = $hook:expr;)+) => { $(
        pub fn $name(m: &mut Match, participants: &[PlayerId], ctx: &mut $context) -> Flow {
            $hook.fold(m, participants, ctx)
        }
    )+ };
}

folds! {
    fold_dodge_declared(DodgeDeclaredContext) = DODGE_DECLARED;
    fold_dodge_resolved(DodgeResolvedContext) = DODGE_RESOLVED;
    fold_dodge_succeeded(DodgeResolvedContext) = DODGE_SUCCEEDED;
    fold_block_declared(BlockDeclaredContext) = BLOCK_DECLARED;
    fold_block_dice_rolled(BlockDiceRolledContext) = BLOCK_DICE_ROLLED;
    fold_push(PushContext) = PUSH;
    fold_follow_up(FollowUpContext) = FOLLOW_UP;
    fold_armour_break(ArmourBreakContext) = ARMOUR_BREAK;
    fold_pickup(PickupContext) = PICKUP;
    fold_catch(CatchContext) = CATCH;
    fold_pass_declared(PassDeclaredContext) = PASS_DECLARED;
    fold_pass_result(PassResultContext) = PASS_RESULT;
    fold_handoff_declared(HandoffDeclaredContext) = HANDOFF_DECLARED;
    fold_injury_roll(InjuryRollContext) = INJURY_ROLL;
    fold_casualty(CasualtyContext) = CASUALTY;
    fold_rush_declared(RushDeclaredContext) = RUSH_DECLARED;
    fold_jump_declared(JumpDeclaredContext) = JUMP_DECLARED;
    fold_jump_resolved(DodgeResolvedContext) = JUMP_RESOLVED;
    fold_stand_up_roll(StandUpRollContext) = STAND_UP_ROLL;
    fold_turn_ending(TurnEndingContext) = TURN_ENDING;
}

pub fn fold_team_reroll_gate(m: &mut Match, ctx: &mut TeamRerollGateContext) -> Flow {
    TEAM_REROLL_GATE.fold(m, &[ctx.player], ctx)
}

pub fn fold_block_result(m: &mut Match, ctx: &mut BlockResultContext) -> Flow {
    let participants = block_participants(m, ctx.attacker, ctx.defender);
    BLOCK_RESULT.fold(m, &participants, ctx)
}

#[must_use]
pub fn block_participants(m: &Match, attacker: PlayerId, defender: PlayerId) -> Vec<PlayerId> {
    let beside = |player| {
        m.find(player)
            .and_then(|player| player.at)
            .map(|at| adjacent_standing(m, at))
    };
    let near: Vec<PlayerId> = [attacker, defender]
        .into_iter()
        .filter_map(beside)
        .flatten()
        .collect();
    gather_participants(
        m,
        Involved {
            actor: attacker,
            target: Some(defender),
            others: &near,
        },
    )
}

#[derive(Clone, Copy, Debug)]
pub struct Involved<'a> {
    pub actor: PlayerId,
    pub target: Option<PlayerId>,
    pub others: &'a [PlayerId],
}

#[must_use]
pub fn gather_participants(m: &Match, involved: Involved) -> Vec<PlayerId> {
    let Involved {
        actor,
        target,
        others,
    } = involved;
    let placed = |player: &PlayerId| m.find(*player)?.at.map(|at| ((at.y, at.x), *player));
    let mut by_position: Vec<_> = others.iter().filter_map(placed).collect();
    by_position.sort_by_key(|(at, _)| *at);
    let mut participants = Vec::from([actor]);
    for player in target
        .into_iter()
        .chain(by_position.into_iter().map(|(_, player)| player))
    {
        if !participants.contains(&player) {
            participants.push(player);
        }
    }
    participants
}

fn is_standing_beside(player: &Player, square: Square) -> bool {
    player.at.is_some_and(|at| at.is_beside(square)) && player.has_tackle_zone()
}

#[must_use]
pub fn adjacent_standing(m: &Match, square: Square) -> Vec<PlayerId> {
    m.everyone()
        .filter(|player| is_standing_beside(player, square))
        .map(|player| player.id)
        .collect()
}

#[must_use]
pub fn adjacent_standing_of(m: &Match, square: Square, list: &[PlayerId]) -> Vec<PlayerId> {
    let is_near = |player: &&PlayerId| {
        m.find(**player)
            .is_some_and(|player| is_standing_beside(player, square))
    };
    list.iter().filter(is_near).copied().collect()
}

#[must_use]
pub fn activation_declared<'a>(
    player: &'a Player,
    action: Action,
    teammates: &'a [&'a Player],
) -> ActivationDeclaredContext<'a> {
    let mut ctx = ActivationDeclaredContext {
        player,
        action,
        teammates,
        gates: Vec::new(),
        triggers: Vec::new(),
    };
    if does_roll_to_act(player) {
        for known in player.skills.iter() {
            let rule = ACTIVATION_DECLARED
                .iter()
                .find(|(skill, _)| *skill == known.skill);
            if let Some((_, rule)) = rule.filter(|(skill, _)| skill_in_effect(player, *skill)) {
                rule(&mut ctx);
            }
        }
    }
    ctx
}

#[must_use]
pub fn activation_gates(
    player: &Player,
    action: Action,
    teammates: &[&Player],
) -> Vec<ActivationGate> {
    activation_declared(player, action, teammates).gates
}

#[must_use]
pub fn does_roll_to_act(player: &Player) -> bool {
    ACTIVATION_DECLARED
        .iter()
        .any(|(skill, _)| player.has(*skill))
}

pub fn fold_action_declared(ctx: &mut ActionDeclaredContext) {
    let player = ctx.player;
    for known in player.skills.iter() {
        let rule = ACTION_DECLARED
            .iter()
            .find(|(skill, _)| *skill == known.skill);
        if let Some((_, rule)) = rule.filter(|(skill, _)| skill_in_effect(player, *skill)) {
            rule(ctx);
        }
    }
}
