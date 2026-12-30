use alloc::vec::Vec;
use core::cmp::Ordering;

use domain::{square::Square, state::words::Action};

use crate::{
    activations::{Activation, Intent},
    block_activations::{
        BlockFromArgs, blitz_activations, blitz_reach, block_activations, block_from,
    },
    board::{FieldPlayer, can_carry, distance},
    gate_activations::gate_priced,
    kickoff_ground::{KickoffGround, likely_receivers, team_squares, under_square},
    reposition_activations::{RoleSquare, reposition_activation},
};

const BALL_SIDE: i32 = 3;

#[derive(Clone, Copy)]
pub struct PlanArgs<'b> {
    pub player: &'b FieldPlayer,
    pub actions: &'b [Action],
    pub squares: &'b [RoleSquare],
}

fn is_near_the_kick(ground: &KickoffGround, target: &FieldPlayer) -> bool {
    ground
        .landing
        .is_some_and(|landing| distance(target.at, landing) <= BALL_SIDE)
        || likely_receivers(ground)
            .iter()
            .any(|receiver| receiver.id == target.id)
}

fn kick_bonus(ground: &KickoffGround, plan: &Activation) -> Option<f64> {
    let (c, player) = (&ground.c, &plan.player);
    let is_blitz = matches!(plan.intent, Intent::Blitz { .. });
    if !is_blitz && !matches!(plan.intent, Intent::Block { .. }) {
        return None;
    }
    let (target, route) = (plan.intent.target()?, plan.intent.route());
    if !ground.kicking || !is_near_the_kick(ground, target) {
        return None;
    }
    let from = route.map_or(player.at, |route| route.to);
    let reach = if is_blitz {
        blitz_reach(&c.board, player, route)
    } else {
        1.0
    };
    let odds = block_from(
        c,
        &BlockFromArgs {
            attacker: player,
            target,
            from,
            helper: None,
            is_blitz,
        },
    );
    Some(reach * odds.knockdown * c.w.cage_break)
}

fn priced_hit(ground: &KickoffGround, mut plan: Activation) -> Activation {
    if let Some(bonus) = kick_bonus(ground, &plan) {
        plan.value += bonus;
    }
    plan
}

fn raw_plans(ground: &KickoffGround, args: PlanArgs) -> Vec<Activation> {
    let PlanArgs {
        player,
        actions,
        squares,
    } = args;
    let c = &ground.c;
    let can = |action| actions.contains(&action);
    let mut plans = Vec::new();
    if ground.landing == Some(player.at) && can(Action::Move) && can_carry(player) {
        return plans;
    }
    if can(Action::Move) {
        let mut all = squares.to_vec();
        all.extend(under_square(ground, player));
        plans.extend(reposition_activation(c, player, &all));
    }
    if can(Action::Blitz) {
        plans.extend(blitz_activations(c, player));
    }
    if can(Action::Block) {
        plans.extend(block_activations(c, player));
    }
    plans
}

fn falling(a: f64, b: f64) -> Ordering {
    b.partial_cmp(&a).unwrap_or(Ordering::Equal)
}

#[must_use]
pub fn player_plans(ground: &KickoffGround, args: PlanArgs) -> Vec<Activation> {
    let raw = raw_plans(ground, args)
        .into_iter()
        .map(|plan| priced_hit(ground, plan))
        .collect();
    let mut plans = gate_priced(&ground.c, raw);
    plans.retain(|plan| plan.value > 0.0);
    plans.sort_by(|a, b| falling(a.value, b.value));
    plans
}

fn is_hit(plan: &Activation) -> bool {
    plan.action != Action::Move
}

fn end_square(plan: &Activation) -> Option<Square> {
    plan.intent.route().map(|route| route.to)
}

fn alone_plans(ground: &KickoffGround, args: PlanArgs) -> Vec<Activation> {
    player_plans(&ground.with_turn_left(args.player, 0.0), args)
}

fn best_value(plans: &[Activation]) -> f64 {
    plans.first().map_or(0.0, |plan| plan.value.max(0.0))
}

#[must_use]
pub fn alone_value(ground: &KickoffGround, args: PlanArgs) -> f64 {
    best_value(&alone_plans(ground, args))
}

struct Alone<'b> {
    player: &'b FieldPlayer,
    plans: Vec<Activation>,
}

fn others_worth(alone: &[Alone], player: &FieldPlayer, count: usize) -> f64 {
    let others = alone.iter().filter(|other| other.player.id != player.id);
    let mut values: Vec<f64> = others.map(|other| best_value(&other.plans)).collect();
    values.sort_by(|a, b| falling(*a, *b));
    values
        .iter()
        .take(count)
        .fold(0.0, |sum, value| sum + value)
}

struct Pool<'b> {
    chosen: &'b [Activation],
    squares: &'b [RoleSquare],
    left: usize,
}

impl<'b> Pool<'b> {
    fn args_of(&self, ground: &'b KickoffGround, player: &'b FieldPlayer) -> PlanArgs<'b> {
        let actions = ground.c.available.get(player.id).unwrap_or_default();
        PlanArgs {
            player,
            actions,
            squares: self.squares,
        }
    }

    fn does_fit(&self, plan: &Activation) -> bool {
        let is_spent = is_hit(plan) && self.chosen.iter().any(is_hit);
        !is_spent
            && self
                .chosen
                .iter()
                .all(|chosen| !shares_square(chosen, plan))
    }

    fn options(&self, ground: &'b KickoffGround) -> Vec<Activation> {
        let is_free = |player: &&FieldPlayer| {
            self.chosen
                .iter()
                .all(|chosen| chosen.player.id != player.id)
        };
        let players = ground.c.board.ours().iter().filter(is_free);
        let alone: Vec<Alone> = players
            .map(|player| Alone {
                player,
                plans: alone_plans(ground, self.args_of(ground, player)),
            })
            .collect();
        let mut options = Vec::new();
        for Alone { player, plans } in &alone {
            let lost = others_worth(&alone, player, self.left.saturating_sub(1));
            if lost > 0.0 {
                options.extend(player_plans(
                    &ground.with_turn_left(player, lost),
                    self.args_of(ground, player),
                ));
            } else {
                options.extend_from_slice(plans);
            }
        }
        options.retain(|plan| self.does_fit(plan));
        options
    }
}

#[must_use]
pub fn team_plans(ground: &KickoffGround, limit: i32) -> Vec<Activation> {
    let limit = usize::try_from(limit).unwrap_or(0);
    let mut chosen: Vec<Activation> = Vec::new();
    let mut squares: Vec<RoleSquare> = team_squares(ground).to_vec();
    while chosen.len() < limit {
        let pool = Pool {
            chosen: &chosen,
            squares: &squares,
            left: limit - chosen.len(),
        };
        let options = pool.options(ground).into_iter();
        let Some(best) =
            options.reduce(|best, plan| if best.value >= plan.value { best } else { plan })
        else {
            break;
        };
        let taken = end_square(&best);
        chosen.push(best);
        squares.retain(|square| Some(square.at) != taken);
    }
    chosen.sort_by_key(is_hit);
    chosen
}

fn shares_square(a: &Activation, b: &Activation) -> bool {
    let at = end_square(a);
    at.is_some() && at == end_square(b)
}
