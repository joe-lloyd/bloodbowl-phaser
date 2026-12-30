use alloc::vec::Vec;
use core::borrow::Borrow;

use domain::{
    ids::PlayerId,
    skill::Skill,
    skills::{
        contexts::GateFailure,
        folds::{activation_gates, does_roll_to_act},
    },
    square::Square,
    state::{player::Player, words::Action},
};

use crate::{
    activation::{Activation, Intent, Role, Tier},
    activation_context::{Context, gamble},
    board::{FieldPlayer, carrier_of, neighbours, standing},
    chance::d6,
    feeding::{FeedingCostArgs, feeding_cost},
    routes::Route,
};

fn leaves_square(plan: &Activation) -> bool {
    plan.intent
        .route()
        .is_some_and(|route| route.first_step().is_some())
}

#[must_use]
pub fn gate_chance<P: Borrow<Player>>(plan: &Activation, teammates: &[P]) -> f64 {
    if !does_roll_to_act(&plan.player) {
        return 1.0;
    }
    let mates: Vec<&Player> = teammates.iter().map(Borrow::borrow).collect();
    let does_count = |on_fail: GateFailure| match on_fail {
        GateFailure::Bloodlust => false,
        GateFailure::Rooted => leaves_square(plan),
        GateFailure::Distracted
        | GateFailure::EndActivation
        | GateFailure::LashOut
        | GateFailure::SquigRage => true,
    };
    let gates = activation_gates(&plan.player, plan.action, &mates);
    gates
        .iter()
        .filter(|gate| does_count(gate.on_fail))
        .fold(1.0, |chance, gate| chance * d6(gate.target - gate.modifier))
}

fn chance_to_act(c: &Context, plan: &Activation) -> f64 {
    if !does_roll_to_act(&plan.player) {
        return 1.0;
    }
    let mates: Vec<&Player> = c.board.game.teammates_of(plan.player.id).collect();
    gate_chance(plan, &mates)
}

fn hit_end(plan: &Activation) -> Square {
    let route = if let Intent::Blitz { route, .. } = &plan.intent {
        route.as_ref()
    } else {
        None
    };
    route.map_or(plan.player.at, |route| route.to)
}

fn hit_feeding(c: &Context, plan: &Activation) -> f64 {
    let Activation { player, action, .. } = plan;
    if !c.skill_plans
        || !matches!(action, Action::Block | Action::Blitz)
        || !player.has(Skill::Bloodlust)
    {
        return 0.0;
    }
    feeding_cost(
        c,
        FeedingCostArgs {
            player,
            action: *action,
            at: hit_end(plan),
            carrying: None,
        },
    )
}

fn is_steadied(player: &Player) -> bool {
    player.has(Skill::ReallyStupid)
}

struct Steady<'b> {
    helper: &'b FieldPlayer,
    route: Route,
}

fn can_steady(c: &Context, helper: &FieldPlayer, big: &FieldPlayer) -> bool {
    helper.id != big.id
        && carrier_of(&c.board).is_none_or(|carrier| carrier.id != helper.id)
        && !is_steadied(helper)
        && standing(helper)
        && c.available.allows(helper.id, Action::Move)
}

fn steady_moves<'b>(c: &'b Context, big: &'b FieldPlayer) -> impl Iterator<Item = Steady<'b>> {
    let helpers = c
        .board
        .ours()
        .iter()
        .filter(move |helper| can_steady(c, helper, big));
    helpers.flat_map(move |helper| {
        let routes = c.move_routes(helper);
        neighbours(&c.board.game.format, big.at).filter_map(move |at| {
            routes.get(at).map(|route| Steady {
                helper,
                route: route.clone(),
            })
        })
    })
}

struct SteadyPlan<'b> {
    big: &'b FieldPlayer,
    best: &'b Activation,
    teammates: &'b [&'b Player],
    alone: f64,
}

fn helped_chance(plan: &SteadyPlan, step: &Steady) -> f64 {
    let moved = step.helper.moved(step.route.to);
    let others = plan
        .teammates
        .iter()
        .copied()
        .filter(|mate| mate.id != step.helper.id);
    let mates: Vec<&Player> = others.chain([&*moved]).collect();
    gate_chance(plan.best, &mates)
}

fn steady_plan(c: &Context, plan: &SteadyPlan, step: Steady) -> Option<Activation> {
    let helped = helped_chance(plan, &step);
    if helped <= plan.alone {
        return None;
    }
    let Steady { helper, route } = step;
    let value = gamble(c, &route, (helped - plan.alone) * plan.best.value);
    let rolls = route.rolls();
    let mut move_beside = Activation {
        player: helper.clone(),
        action: Action::Move,
        intent: Intent::Reposition {
            role: Role::Steady,
            route,
            partner: None,
        },
        tier: Tier::Prepare,
        value,
        own: None,
        rolls,
    };
    move_beside.value *= chance_to_act(c, &move_beside);
    Some(move_beside)
}

fn best_plan<'p>(plans: &'p [Activation], player: &FieldPlayer) -> Option<&'p Activation> {
    let own = plans
        .iter()
        .filter(|plan| plan.player.id == player.id && plan.value > 0.0);
    own.fold(None, |top: Option<&Activation>, plan| match top {
        Some(top) if plan.value <= top.value => Some(top),
        Some(_) | None => Some(plan),
    })
}

type Waits = Vec<(PlayerId, f64)>;

struct Support {
    moves: Vec<Activation>,
    wait: Waits,
}

fn steady_support(c: &Context, plans: &[Activation]) -> Support {
    let mut support = Support {
        moves: Vec::new(),
        wait: Vec::new(),
    };
    for big in c.board.ours().iter().filter(|big| is_steadied(big)) {
        let Some(best) = best_plan(plans, big) else {
            continue;
        };
        let teammates: Vec<&Player> = c.board.game.teammates_of(big.id).collect();
        let alone = gate_chance(best, &teammates);
        let plan = SteadyPlan {
            big,
            best,
            teammates: &teammates,
            alone,
        };
        let steps = steady_moves(c, plan.big).filter_map(|step| steady_plan(c, &plan, step));
        let moves: Vec<Activation> = steps.filter(|step| step.value > 0.0).collect();
        if moves.is_empty() {
            continue;
        }
        let gain = moves
            .iter()
            .fold(f64::NEG_INFINITY, |most, step| most.max(step.value))
            / best.value;
        support.wait.push((big.id, (alone - gain).max(0.0) / alone));
        support.moves.extend(moves);
    }
    support
}

fn gated_value(c: &Context, plan: &Activation, wait: &[(PlayerId, f64)]) -> f64 {
    let fed = plan.value - hit_feeding(c, plan);
    if fed <= 0.0 {
        return fed;
    }
    let chance = chance_to_act(c, plan);
    if chance >= 1.0 {
        return fed;
    }
    let waits = wait.iter().find(|(held, _)| *held == plan.player.id);
    fed * chance * waits.map_or(1.0, |(_, share)| *share)
}

#[must_use]
pub fn gate_only(c: &Context, plan: &Activation) -> f64 {
    gated_value(c, plan, &[])
}

#[must_use]
pub fn gate_priced(c: &Context, mut plans: Vec<Activation>) -> Vec<Activation> {
    let Support { moves, wait } = steady_support(c, &plans);
    for plan in &mut plans {
        plan.value = gated_value(c, plan, &wait);
    }
    plans.extend(moves);
    plans
}
