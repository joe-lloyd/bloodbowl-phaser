use alloc::{rc::Rc, vec::Vec};
use core::cmp::Ordering;

use domain::{
    ids::{PlayerId, TeamId},
    state::words::Action,
};

pub use crate::activation::{
    Activation, Intent, PlanIdentity, Role, Tier, plain_activation, plan_identity,
};
use crate::{
    activation_context::{Context, ContextArgs, context, for_activation},
    available::Available,
    ball_activations::{carrier_activations, deep_receiver_activations, handoff_activations},
    block_activations::{
        MarkerHit, assist_activations, blitz_activations, block_activations,
        carrier_blitz_activations, hit_keeps_turn_chance,
    },
    board::{Board, FieldPlayer, ball_focuses, carried_by, carrier_of, first_ball, focus_ball},
    chance::{Sequence, Stage, sequence_chance},
    chomp_pin::with_pin_moves,
    feeding::{UnfedChanceArgs, unfed_chance},
    feeding_support::{
        feed_activations, feeding_support_activations, hit_feeding_support, holds_feeding_support,
    },
    foul_activations::foul_activations,
    fumblerooski_activations::fumblerooski_activations,
    gate_activations::{gate_only, gate_priced},
    last_turns::{last_turn_receivers, pass_plans},
    launch_chain::{launch_handoffs, pickup_launches},
    order::by_id,
    pickup_activations::pickup_activation,
    punt_activations::punt_activations,
    replacement_activations::{pending_replacement, replacement_blitzes},
    reposition_activations::{reposition_activation, role_squares},
    skill_activations::skill_plans,
    throw_feeds::throw_feeds,
    turn_value::{Alone, Turn, charge_moves, rank_turn, turn_left, turn_of},
    weights::Weights,
};

fn by_tier(a: &Activation, b: &Activation) -> Ordering {
    a.tier
        .cmp(&b.tier)
        .then_with(|| by_id(&a.player, &b.player))
}

fn sort_activations(mut list: Vec<Activation>) -> Vec<Activation> {
    list.sort_by(|a, b| {
        b.value
            .partial_cmp(&a.value)
            .unwrap_or(Ordering::Equal)
            .then_with(|| by_tier(a, b))
    });
    list
}

fn own_plan(c: &Context, mate: &FieldPlayer) -> f64 {
    let actions = c.available.get(mate.id).unwrap_or_default();
    let plans = for_player(&for_activation(c, mate, 0.0), mate, actions);
    plans.iter().fold(0.0, |best, plan| best.max(plan.value))
}

fn carrier_moves(c: &Context, player: &FieldPlayer) -> Vec<Activation> {
    let mut plans = carrier_activations(c, player);
    plans.extend(fumblerooski_activations(c, player, &|mate| {
        own_plan(c, mate)
    }));
    plans
}

fn carrier_options(c: &Context, player: &FieldPlayer, actions: &[Action]) -> Vec<Activation> {
    let can = |action| actions.contains(&action);
    let mut plans = if can(Action::Move) {
        carrier_moves(c, player)
    } else {
        Vec::new()
    };
    if can(Action::Handoff) {
        plans.extend(handoff_activations(c, player));
        plans.extend(launch_handoffs(c, player));
    }
    if can(Action::Pass) {
        plans.extend(pass_plans(c, player));
    }
    if can(Action::Punt) {
        plans.extend(punt_activations(c, player));
    }
    if can(Action::Blitz) {
        plans.extend(carrier_blitz_activations(c, player));
    }
    plans
}

fn field_options(c: &Context, player: &FieldPlayer, actions: &[Action]) -> Vec<Activation> {
    let can = |action| actions.contains(&action);
    let mut plans = pickup_options(c, player, actions);
    plans.extend(pickup_launches(c, player));
    if can(Action::Block) {
        plans.extend(block_activations(c, player));
    }
    if c.skill_plans {
        plans.extend(
            actions
                .iter()
                .filter_map(|action| skill_plans(c, player, *action))
                .flatten(),
        );
    }
    if can(Action::Blitz) {
        plans.extend(blitz_activations(c, player));
        plans.extend(replacement_blitzes(c, player, None));
    }
    if can(Action::Foul) {
        plans.extend(foul_activations(c, player));
    }
    if can(Action::Move) {
        plans.extend(reposition_activation(c, player, &role_squares(c)));
    }
    plans
}

fn is_carrier(c: &Context, player: &FieldPlayer) -> bool {
    carrier_of(&c.board).is_some_and(|carrier| carrier.id == player.id)
}

fn for_player(c: &Context, player: &FieldPlayer, actions: &[Action]) -> Vec<Activation> {
    let mut plans = if is_carrier(c, player) {
        carrier_options(c, player, actions)
    } else {
        field_options(c, player, actions)
    };
    plans.retain(|plan| plan.value > 0.0 && actions.contains(&plan.action));
    plans
}

fn pickup_options(c: &Context, player: &FieldPlayer, actions: &[Action]) -> Vec<Activation> {
    let known = [Action::Move, Action::Blitz, Action::Handoff]
        .into_iter()
        .find(|action| actions.contains(action));
    let Some(action) = known else {
        return Vec::new();
    };
    let taken = |plan| {
        if action == Action::Move {
            plan
        } else {
            Activation { action, ..plan }
        }
    };
    pickup_activation(c, player)
        .into_iter()
        .map(taken)
        .collect()
}

#[derive(Clone)]
pub struct ActivationsArgs<'a> {
    pub board: Rc<Board<'a>>,
    pub w: Rc<Weights>,
    pub available: Available<'a>,
    pub skill_plans: bool,
}

fn best_per_plan(plans: Vec<Activation>) -> Vec<Activation> {
    let mut best: Vec<(PlanIdentity, Activation)> = Vec::new();
    for plan in plans {
        let identity = plan_identity(&plan);
        match best.iter_mut().find(|(held, _)| *held == identity) {
            Some((_, seen)) if plan.value > seen.value => *seen = plan,
            Some(_) => {}
            None => best.push((identity, plan)),
        }
    }
    sort_activations(best.into_iter().map(|(_, plan)| plan).collect())
}

fn holds_other_ball(board: &Board, player: PlayerId) -> bool {
    carried_by(board, player).is_some_and(|held| held.id() != first_ball(board).id())
}

#[must_use]
pub fn activations(args: &ActivationsArgs) -> Vec<Activation> {
    if args.board.balls.is_single() {
        return activations_on(args.clone());
    }
    let mut plans = Vec::new();
    for board in ball_focuses(&args.board) {
        let own = activations_on(ActivationsArgs {
            board: Rc::clone(&board),
            ..args.clone()
        });
        plans.extend(
            own.into_iter()
                .filter(|plan| !holds_other_ball(&board, plan.player.id)),
        );
    }
    best_per_plan(plans)
}

fn extra_plans(c: &Context, plans: &[Activation], turn: &Turn) -> Vec<Activation> {
    let carrier = carrier_of(&c.board).filter(|carrier| carrier.team == c.board.us);
    let mut extras = carrier.map_or_default(|carrier| deep_receiver_activations(c, carrier));
    extras.extend(assist_activations(c, plans));
    extras.extend(hit_feeding_support(c, plans, |player| {
        turn_left(turn, player)
    }));
    extras.extend(feeding_support_activations(c));
    extras.extend(last_turn_receivers(c));
    extras.extend(throw_feeds(c));
    extras
}

fn activations_on(args: ActivationsArgs) -> Vec<Activation> {
    let ActivationsArgs {
        board,
        w,
        available,
        skill_plans,
    } = args;
    let c = context(ContextArgs {
        board,
        w,
        available,
        skill_plans,
    });
    let (turn, mut plans) = turn_plans(&c);
    let extras = extra_plans(&c, &plans, &turn);
    plans.extend(charge_moves(extras, &turn));
    let mut priced = with_pin_moves(&c, gate_priced(&c, plans));
    priced.retain(|plan| plan.value > 0.0);
    rank_turn(hit_markers_first(&c, priced), &turn, by_tier)
}

fn alone_plans<'b>(c: &'b Context, actor: Option<PlayerId>) -> Vec<Alone<'b>> {
    let ready = c
        .board
        .ours()
        .iter()
        .filter(|player| Some(player.id) != actor);
    let alone = |player: &'b FieldPlayer| {
        let actions = c.available.get(player.id)?;
        Some(Alone {
            player,
            plans: for_player(&for_activation(c, player, 0.0), player, actions),
        })
    };
    ready.filter_map(alone).collect()
}

fn turn_from(c: &Context, alone: &[Alone]) -> Turn {
    turn_of(c, alone, |plan| gate_only(c, plan))
}

fn turn_plans(c: &Context) -> (Turn, Vec<Activation>) {
    let alone = alone_plans(c, None);
    let turn = turn_from(c, &alone);
    let mut all = Vec::new();
    for Alone { player, plans } in alone {
        let lost = turn_left(&turn, player);
        if lost > 0.0 {
            let actions = c.available.get(player.id).unwrap_or_default();
            all.extend(for_player(
                &for_activation(c, player, lost),
                player,
                actions,
            ));
        } else {
            all.extend(plans);
        }
    }
    (turn, all)
}

#[must_use]
pub fn turn_left_for(c: &Context, actor: PlayerId) -> f64 {
    turn_from(c, &alone_plans(c, Some(actor))).total
}

fn marker_hit<'b>(plan: &'b Activation, markers: &[PlayerId]) -> Option<MarkerHit<'b>> {
    if !matches!(plan.tier, Tier::SureBlock | Tier::Blitz) {
        return None;
    }
    let is_blitz = matches!(plan.intent, Intent::Blitz { .. });
    if !is_blitz && !matches!(plan.intent, Intent::Block { .. }) {
        return None;
    }
    let target = plan
        .intent
        .target()
        .filter(|target| markers.contains(&target.id))?;
    Some(MarkerHit {
        attacker: &plan.player,
        target,
        route: plan.intent.route(),
        is_blitz,
    })
}

fn scores_at_least(c: &Context, (carrier, plan): (&FieldPlayer, &Activation), chance: f64) -> bool {
    let Intent::Score { route } = &plan.intent else {
        return false;
    };
    let stages = [Stage {
        player: carrier,
        rolls: &plan.rolls,
    }];
    let score = sequence_chance(Sequence {
        stages: &stages,
        team_reroll: c.team_reroll,
    });
    let unfed = unfed_chance(
        c,
        UnfedChanceArgs {
            player: carrier,
            action: Action::Move,
            at: route.to,
        },
    );
    score * (1.0 - unfed) >= chance
}

fn hit_markers_first(c: &Context, mut plans: Vec<Activation>) -> Vec<Activation> {
    let Some(carrier) = carrier_of(&c.board).filter(|carrier| carrier.team == c.board.us) else {
        return plans;
    };
    let near = c
        .board
        .theirs()
        .iter()
        .filter(|rival| rival.at.is_beside(carrier.at) && rival.has_tackle_zone());
    let markers: Vec<PlayerId> = near.map(|rival| rival.id).collect();
    if markers.is_empty() {
        return plans;
    }
    let others = plans.iter().filter(|plan| plan.player.id != carrier.id);
    let chances = others
        .filter_map(|plan| marker_hit(plan, &markers))
        .map(|hit| hit_keeps_turn_chance(c, &hit));
    let Some(hit_first) = chances.reduce(f64::max) else {
        return plans;
    };
    plans.retain(|plan| {
        plan.player.id != carrier.id
            || plan.action != Action::Move
            || scores_at_least(c, (carrier, plan), hit_first)
    });
    plans
}

fn free_run(c: &Context, player: &FieldPlayer) -> Vec<Activation> {
    let mut plans = pickup_activation(c, player);
    plans.extend(reposition_activation(c, player, &role_squares(c)));
    plans
}

fn movement_continuation(c: &Context, player: &FieldPlayer) -> Vec<Activation> {
    if holds_feeding_support(c, player) {
        return Vec::new();
    }
    if is_carrier(c, player) {
        return carrier_moves(c, player);
    }
    let mut plans = free_run(c, player);
    let support = feeding_support_activations(c)
        .into_iter()
        .chain(last_turn_receivers(c));
    plans.extend(support.filter(|plan| plan.player.id == player.id));
    plans.extend(feed_activations(c, player));
    plans
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum BlitzBlock {
    Ahead,
    Used,
}

fn blitz_continuation(c: &Context, player: &FieldPlayer, block: BlitzBlock) -> Vec<Activation> {
    if let Some(declared) = pending_replacement(&c.board, player.id) {
        return replacement_blitzes(c, player, Some(declared));
    }
    let is_carrying = is_carrier(c, player);
    match block {
        BlitzBlock::Ahead if is_carrying => carrier_blitz_activations(c, player),
        BlitzBlock::Ahead => {
            let mut plans = blitz_activations(c, player);
            plans.extend(pickup_activation(c, player));
            plans
        }
        BlitzBlock::Used if is_carrying => carrier_activations(c, player),
        BlitzBlock::Used => {
            let mut plans = free_run(c, player);
            plans.extend(feed_activations(c, player));
            plans
        }
    }
}

fn handoff_continuation(c: &Context, player: &FieldPlayer) -> Vec<Activation> {
    if !is_carrier(c, player) {
        return pickup_activation(c, player);
    }
    let mut plans = handoff_activations(c, player);
    plans.extend(launch_handoffs(c, player));
    plans
}

fn pass_continuation(c: &Context, player: &FieldPlayer) -> Vec<Activation> {
    if is_carrier(c, player) {
        pass_plans(c, player)
    } else {
        pickup_activation(c, player)
    }
}

fn usual_continuation(c: &Context, args: &ContinuationPlansArgs) -> Vec<Activation> {
    let ContinuationPlansArgs { player, action, .. } = args;
    match action {
        Action::Blitz => blitz_continuation(c, player, args.blitz_block),
        Action::Move => movement_continuation(c, player),
        Action::Block => block_activations(c, player),
        Action::Handoff => handoff_continuation(c, player),
        Action::Pass => pass_continuation(c, player),
        Action::Foul => foul_activations(c, player),
        Action::Punt if is_carrier(c, player) => punt_activations(c, player),
        Action::Punt
        | Action::MultipleBlock
        | Action::ThrowTeamMate
        | Action::SecureBall
        | Action::Special
        | Action::Stab
        | Action::BreatheFire
        | Action::Vomit
        | Action::Gaze
        | Action::Chomp
        | Action::Chainsaw
        | Action::ThrowBomb
        | Action::BallAndChain
        | Action::Forgoe => Vec::new(),
    }
}

fn continuation_options(c: &Context, args: &ContinuationPlansArgs) -> Vec<Activation> {
    let own = if c.skill_plans {
        skill_plans(c, &args.player, args.action)
    } else {
        None
    };
    own.unwrap_or_else(|| usual_continuation(c, args))
}

#[derive(Clone)]
pub struct ContinuationPlansArgs<'a> {
    pub board: Rc<Board<'a>>,
    pub w: Rc<Weights>,
    pub player: FieldPlayer,
    pub action: Action,
    pub blitz_block: BlitzBlock,
    pub available: Available<'a>,
    pub skill_plans: bool,
    pub turn_left: Option<f64>,
}

fn continuation_boards<'a>(board: &Rc<Board<'a>>, player: PlayerId) -> Vec<Rc<Board<'a>>> {
    if board.balls.is_single() {
        return Vec::from([Rc::clone(board)]);
    }
    let held = carried_by(board, player).map(|held| Vec::from([focus_ball(board, held.id())]));
    held.unwrap_or_else(|| ball_focuses(board))
}

#[must_use]
pub fn aims_at(against: Option<TeamId>, plan: &Activation) -> bool {
    let target = plan.intent.target();
    against
        .zip(target)
        .is_none_or(|(against, target)| target.team == against)
}

#[must_use]
pub fn continuation_plans(args: &ContinuationPlansArgs) -> Vec<Activation> {
    let against = args
        .board
        .game
        .active
        .as_ref()
        .and_then(|active| active.against);
    let boards = continuation_boards(&args.board, args.player.id);
    let is_only = boards.len() == 1;
    let mut plans = Vec::new();
    for board in boards {
        plans.extend(continuation_on(&ContinuationPlansArgs {
            board,
            ..args.clone()
        }));
    }
    plans.retain(|plan| aims_at(against, plan));
    if is_only { plans } else { best_per_plan(plans) }
}

fn continuation_context<'a>(args: &ContinuationPlansArgs<'a>) -> Context<'a> {
    context(ContextArgs {
        board: Rc::clone(&args.board),
        w: Rc::clone(&args.w),
        available: args
            .available
            .with(args.player.id, Vec::from([args.action])),
        skill_plans: args.skill_plans,
    })
}

#[must_use]
pub fn actor_turn_left(args: &ContinuationPlansArgs) -> f64 {
    turn_left_for(&continuation_context(args), args.player.id)
}

fn continuation_on(args: &ContinuationPlansArgs) -> Vec<Activation> {
    let turn = continuation_context(args);
    let left = args
        .turn_left
        .unwrap_or_else(|| turn_left_for(&turn, args.player.id));
    let mut options = continuation_options(&for_activation(&turn, &args.player, left), args);
    options.retain(|plan| plan.value > 0.0);
    sort_activations(options)
}

#[must_use]
pub fn continuation(args: &ContinuationPlansArgs) -> Option<Activation> {
    continuation_plans(args).into_iter().next()
}
