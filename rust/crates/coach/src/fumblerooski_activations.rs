use alloc::{rc::Rc, vec::Vec};
use core::cell::RefCell;

use domain::{
    ids::PlayerId,
    rules::{
        roll_preview::{CatchTargetArgs, PickupTargetArgs, catch_target, pickup_target},
        stalling::stalling_hits_on,
        turn_spend::{Declaration, may_spend},
    },
    skill::Skill,
    skills::contexts::CatchOrigin,
    square::Square,
    state::{player::Player, words::Action},
    table::Table,
};

use crate::{
    activation::{Activation, Intent, Tier},
    activation_context::{Context, ContextArgs, context, tier_for},
    available::Available,
    ball_activations::{
        CARRY_TURNS, animosity_passes, carrier_activations, carrier_square, pace_worth, stalls,
    },
    board::{
        BallView, Board, BoardMove, FieldPlayer, can_carry, map_balls, neighbours, project_board,
        standing,
    },
    chance::{d6, with_reroll},
    late_reach::next_turn_reach,
    routes::{Route, Terms, routes_for},
};

fn dropped_at<'a>(board: &Board<'a>, carrier: &Player, at: Square) -> Board<'a> {
    board.with_balls(map_balls(board, |ball| match ball {
        BallView::Carried {
            id,
            carrier: holder,
            ..
        } if holder.id == carrier.id => BallView::Loose { id: *id, at },
        BallView::Carried { .. } | BallView::Loose { .. } | BallView::None { .. } => ball.clone(),
    }))
}

fn found_on(board: &Board, mate: &FieldPlayer) -> FieldPlayer {
    board
        .ours()
        .iter()
        .find(|player| player.id == mate.id)
        .unwrap_or(mate)
        .clone()
}

fn picked_up_at<'a>(board: &Board<'a>, mate: &FieldPlayer, at: Square) -> Board<'a> {
    let mut moved = project_board(board, &[BoardMove { player: mate, at }]);
    let holder = found_on(&moved, mate);
    moved.balls = map_balls(&moved, |ball| match ball {
        BallView::Loose { id, at: lies } if *lies == at => BallView::Carried {
            id: *id,
            at,
            carrier: holder.clone(),
        },
        BallView::Carried { .. } | BallView::Loose { .. } | BallView::None { .. } => ball.clone(),
    });
    moved
}

fn is_free_square(board: &Board, at: Square) -> bool {
    board.occupant(at).is_none() && board.balls.iter().all(|ball| ball.at() != Some(at))
}

struct Holding<'b, 'a> {
    after: &'b Context<'a>,
    mate: &'b FieldPlayer,
    at: Square,
    used: i32,
}

fn held_context<'a>(holding: &Holding<'_, 'a>) -> (FieldPlayer, Context<'a>) {
    let Holding {
        after,
        mate,
        at,
        used,
    } = *holding;
    let board = Rc::new(picked_up_at(&after.board, mate, at));
    let holder = found_on(&board, mate);
    let available = after.available.clone();
    let args = ContextArgs {
        board: Rc::clone(&board),
        w: Rc::clone(&after.w),
        available,
        skill_plans: true,
    };
    let run = Rc::new(routes_for(
        &board,
        &holder,
        Terms {
            extra_used: used,
            ..Terms::default()
        },
    ));
    let held = Context {
        route_view: after.route_view.with(mate.id, Rc::clone(&run)),
        plain_view: after.plain_view.with(mate.id, run),
        ..context(args)
    };
    (holder, held)
}

fn crowd_cost(c: &Context, holder: &FieldPlayer) -> f64 {
    if !stalls(c, holder) {
        return 0.0;
    }
    let penalty = c.board.game.format.rules.stalling_penalty;
    d6(stalling_hits_on(penalty, c.board.game.turn.number)) * (c.w.ball_loss + c.w.own_down)
}

fn holding_value(c: &Context, carrier: &FieldPlayer, holding: &Holding) -> f64 {
    let (holder, held) = held_context(holding);
    let plans = carrier_activations(&held, &holder);
    let score = plans
        .iter()
        .position(|plan| matches!(plan.intent, Intent::Score { .. }));
    let others = plans
        .iter()
        .enumerate()
        .filter(|(place, _)| Some(*place) != score);
    let best = others.map(|(_, plan)| plan.value).fold(0.0, f64::max);
    let handed =
        carrier_square(&held, holding.at, &holder) - carrier_square(c, carrier.at, carrier) + best
            - crowd_cost(&held, &holder)
            + pace_worth(
                c,
                next_turn_reach(holding.mate) - next_turn_reach(carrier),
                CARRY_TURNS,
            );
    let scored = score
        .and_then(|place| plans.get(place))
        .map_or(f64::NEG_INFINITY, |plan| plan.value);
    handed.max(scored)
}

fn may_hand_off(c: &Context, carrier: &Player) -> bool {
    let game = c.board.game;
    c.available.allows(carrier.id, Action::Handoff)
        && may_spend(&game.format, &game.turn.spend, Declaration::Handoff)
}

fn transfer(c: &Context, chance: f64, held: f64) -> f64 {
    chance * held - (1.0 - chance) * (c.turnover + c.w.ball_loss)
}

fn catch_chance(c: &Context, carrier: &Player, mate: &Player) -> f64 {
    let args = CatchTargetArgs {
        player: mate,
        opponents: c.board.theirs(),
        origin: CatchOrigin::Handoff,
    };
    let caught = d6(catch_target(c.board.game, &args));
    let sure = if mate.has(Skill::Catch) {
        with_reroll(caught)
    } else {
        caught
    };
    sure * animosity_passes(carrier, mate)
}

fn after_drop<'a>(c: &Context<'a>, carrier: &FieldPlayer, at: Square) -> Context<'a> {
    let available: Available = c.available.without(carrier.id);
    let board = Rc::new(dropped_at(&c.board, carrier, at));
    context(ContextArgs {
        board,
        w: Rc::clone(&c.w),
        available,
        skill_plans: true,
    })
}

fn handed_value(c: &Context, carrier: &FieldPlayer, mate: &FieldPlayer) -> f64 {
    if !may_hand_off(c, carrier) {
        return f64::NEG_INFINITY;
    }
    let after = after_drop(c, carrier, mate.at);
    let held = holding_value(
        c,
        carrier,
        &Holding {
            after: &after,
            mate,
            at: mate.at,
            used: 0,
        },
    );
    transfer(c, catch_chance(c, carrier, mate), held)
}

type OwnPlan<'b> = &'b dyn Fn(&FieldPlayer) -> f64;

type Costs = RefCell<Table<PlayerId, f64>>;

fn known_cost(costs: &Costs, player: PlayerId, make: impl FnOnce() -> f64) -> f64 {
    let known = costs.borrow().get(player).copied();
    known.unwrap_or_else(|| {
        let cost = make();
        costs.borrow_mut().set(player, cost);
        cost
    })
}

struct Dropping<'b, 'a> {
    c: &'b Context<'a>,
    carrier: &'b FieldPlayer,
    held: f64,
    keep: f64,
    own_plan: OwnPlan<'b>,
    own: Costs,
    handed: Costs,
}

struct Best<'b> {
    receiver: &'b FieldPlayer,
    chance: f64,
    value: f64,
}

impl<'b> Dropping<'b, '_> {
    fn collected(&self, after: &Context, mate: &'b FieldPlayer, route: &Route) -> Option<Best<'b>> {
        let Self { c, carrier, .. } = *self;
        let used = i32::try_from(route.path().len()).unwrap_or(0);
        let holding = Holding {
            after,
            mate,
            at: route.to,
            used,
        };
        let chance = route.chance();
        let spent = known_cost(&self.own, mate.id, || (self.own_plan)(mate));
        let value = transfer(c, chance, holding_value(c, carrier, &holding)) - spent;
        if value <= self.keep {
            return None;
        }
        let handed = known_cost(&self.handed, mate.id, || handed_value(c, carrier, mate));
        (value > handed - spent).then_some(Best {
            receiver: mate,
            chance,
            value,
        })
    }

    fn drop_for(&self, at: Square) -> Option<Activation> {
        let Self { c, carrier, .. } = *self;
        let after = after_drop(c, carrier, at);
        let mut best: Option<Best> = None;
        for mate in c
            .board
            .ours()
            .iter()
            .filter(|mate| mate.id != carrier.id && standing(mate) && can_carry(mate))
        {
            if !after.available.allows(mate.id, Action::Move) {
                continue;
            }
            let routes = after.routes(mate);
            let found = routes
                .get(at)
                .and_then(|route| self.collected(&after, mate, route));
            if let Some(found) =
                found.filter(|found| best.as_ref().is_none_or(|best| found.value > best.value))
            {
                best = Some(found);
            }
        }
        best.map(
            |Best {
                 receiver,
                 chance,
                 value,
             }| self.plan((at, receiver), chance, value),
        )
    }

    fn plan(&self, (aim, receiver): (Square, &FieldPlayer), chance: f64, value: f64) -> Activation {
        Activation {
            player: self.carrier.clone(),
            action: Action::Move,
            intent: Intent::Fumblerooski {
                aim,
                receiver: receiver.clone(),
            },
            tier: tier_for(chance, self.c.w.safe_move, Tier::Handoff),
            value,
            own: None,
            rolls: Vec::new(),
        }
    }

    fn leave_for(&self, at: Square) -> Option<Activation> {
        let Self {
            c, carrier, held, ..
        } = *self;
        let cost = crowd_cost(c, carrier);
        if cost == 0.0 {
            return None;
        }
        let args = PickupTargetArgs {
            player: carrier,
            square: at,
            opponents: c.board.theirs(),
        };
        let again = d6(pickup_target(c.board.game, &args));
        let sure = if carrier.has(Skill::SureHands) {
            with_reroll(again)
        } else {
            again
        };
        let value = held * sure;
        (value > held - cost).then(|| self.plan((at, carrier), sure, value))
    }
}

#[must_use]
pub fn fumblerooski_activations(
    c: &Context,
    carrier: &FieldPlayer,
    own_plan: OwnPlan,
) -> Vec<Activation> {
    if !c.skill_plans
        || !carrier.has(Skill::Fumblerooski)
        || !c.available.allows(carrier.id, Action::Move)
    {
        return Vec::new();
    }
    let held = carrier_activations(c, carrier)
        .iter()
        .map(|plan| plan.value)
        .fold(0.0, f64::max);
    let dropping = Dropping {
        c,
        carrier,
        held,
        keep: held - crowd_cost(c, carrier),
        own_plan,
        own: Costs::default(),
        handed: Costs::default(),
    };
    let open =
        neighbours(&c.board.game.format, carrier.at).filter(|at| is_free_square(&c.board, *at));
    open.filter_map(|at| dropping.drop_for(at).or_else(|| dropping.leave_for(at)))
        .collect()
}
