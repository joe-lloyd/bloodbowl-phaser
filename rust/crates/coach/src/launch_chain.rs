use alloc::{rc::Rc, vec::Vec};

use domain::{
    rules::{
        roll_preview::{CatchTargetArgs, catch_target},
        throw_teammate::is_right_stuff_eligible,
    },
    skills::{contexts::CatchOrigin, reroll_arbiter::skill_reroll_available},
    square::Square,
    state::words::Action,
};

use crate::{
    activation::{Activation, Intent, Tier},
    activation_context::{Context, ContextArgs, context, gamble, tier_for},
    ball_activations::{animosity_passes, approach_to},
    board::{
        BallView, Board, BoardMove, FieldPlayer, can_carry, distance, first_ball, loose_ball,
        map_balls, project_board, standing,
    },
    board_memo::Family,
    cells::{Key, key},
    chance::{RollKind, RollTarget, Sequence, Stage, sequence_outcome},
    gate_activations::gate_chance,
    landings::is_carrying,
    late_plans::final_ball_loss,
    pickup_activations::pickup_pace,
    routes::{MovesLeft, Route, Terms, moves_left, routes_for, with_team_reroll},
    teammate_activations::{BestLaunchArgs, best_launch, landing_for, throwable},
    throw_feeds::ready_thrower,
};

fn throwers_beside<'b>(
    c: &'b Context,
    mate: &'b FieldPlayer,
    actor: &'b FieldPlayer,
) -> impl Iterator<Item = &'b FieldPlayer> {
    c.board.ours().iter().filter(move |thrower| {
        thrower.id != actor.id
            && thrower.at.is_beside(mate.at)
            && throwable(thrower, mate)
            && ready_thrower(c, thrower)
    })
}

fn is_launchable(c: &Context, mate: &FieldPlayer, actor: &FieldPlayer) -> bool {
    mate.id != actor.id
        && is_right_stuff_eligible(mate)
        && standing(mate)
        && can_carry(mate)
        && c.available.has(mate.id)
        && throwers_beside(c, mate, actor).next().is_some()
}

fn found_on<'b>(board: &'b Board, player: &'b FieldPlayer) -> &'b FieldPlayer {
    board
        .ours()
        .iter()
        .find(|mate| mate.id == player.id)
        .unwrap_or(player)
}

fn holding<'a>(board: &Board<'a>, holder: &FieldPlayer, at: Square) -> Board<'a> {
    let mut placed = project_board(board, &[BoardMove { player: holder, at }]);
    let held = found_on(&placed, holder).clone();
    let focus = first_ball(board).id();
    placed.balls = map_balls(&placed, |ball| {
        if ball.id() == focus {
            BallView::Carried {
                id: focus,
                at,
                carrier: held.clone(),
            }
        } else {
            ball.clone()
        }
    });
    placed
}

#[derive(Clone)]
struct Launch {
    value: f64,
    thrower: Option<FieldPlayer>,
}

struct Launches;

impl Family for Launches {
    type Key = (u32, u32, Key);
    type Value = Launch;
}

#[derive(Clone, Copy)]
struct Handover<'b> {
    carrier: &'b FieldPlayer,
    mate: &'b FieldPlayer,
    at: Square,
}

fn launch_worth(c: &Context, handover: Handover) -> Launch {
    let Handover { carrier, mate, at } = handover;
    let place = (c.board.serial_of(carrier), c.board.serial_of(mate), key(at));
    c.shared_memo()
        .get_or::<Launches>(place, || launch_worth_of(c, handover))
}

fn launch_worth_of(c: &Context, Handover { carrier, mate, at }: Handover) -> Launch {
    let moved = project_board(
        &c.board,
        &[BoardMove {
            player: carrier,
            at,
        }],
    );
    let after = Rc::new(holding(&moved, mate, mate.at));
    let available = c.available.without(carrier.id);
    let args = ContextArgs {
        board: Rc::clone(&after),
        w: Rc::clone(&c.w),
        available,
        skill_plans: true,
    };
    let fresh = context(args);
    let thrown = found_on(&after, mate);
    let mut best = Launch {
        value: 0.0,
        thrower: None,
    };
    for thrower in throwers_beside(&fresh, thrown, carrier) {
        let landing = landing_for(&fresh, thrown);
        let plan = best_launch(
            &fresh,
            BestLaunchArgs {
                thrower,
                mate: thrown,
                landing: &landing,
                route: None,
            },
        );
        let value = plan.map_or(0.0, |plan| plan.value * gate_chance(&plan, after.ours()));
        if value > best.value {
            best = Launch {
                value,
                thrower: Some(thrower.clone()),
            };
        }
    }
    best
}

fn drop_cost(c: &Context, at: Square) -> f64 {
    if c.board.turns_left == 0 {
        final_ball_loss(&c.board, at, c.w.ball_loss)
    } else {
        c.turnover + c.w.own_down + c.w.ball_loss
    }
}

fn catches(c: &Context, stages: &[Stage]) -> f64 {
    let sequence = Sequence {
        stages,
        team_reroll: c.team_reroll,
    };
    sequence_outcome(sequence, |player, skill| {
        skill_reroll_available(c.board.game, player.id, skill)
    })
    .success
}

fn launch_handoff(c: &Context, carrier: &FieldPlayer, mate: &FieldPlayer) -> Option<Activation> {
    if !is_launchable(c, mate, carrier) {
        return None;
    }
    let approach = approach_to(c, carrier, mate)?;
    let at = approach.route().map_or(carrier.at, |route| route.to);
    let launch = launch_worth(c, Handover { carrier, mate, at });
    if launch.value <= 0.0 {
        return None;
    }
    let args = CatchTargetArgs {
        player: mate,
        opponents: c.board.theirs(),
        origin: CatchOrigin::Handoff,
    };
    let catch = RollTarget::of(RollKind::Catch, catch_target(c.board.game, &args));
    let mut rolls = approach.rolls();
    let stages = [
        Stage {
            player: carrier,
            rolls: &rolls,
        },
        Stage {
            player: mate,
            rolls: &[catch],
        },
    ];
    let chance = animosity_passes(carrier, mate) * catches(c, &stages);
    rolls.push(catch);
    Some(Activation {
        player: carrier.clone(),
        action: Action::Handoff,
        intent: Intent::Handoff {
            to: mate.clone(),
            route: approach.route().cloned(),
            launcher: launch.thrower,
        },
        tier: tier_for(chance, c.w.safe_move, Tier::Handoff),
        value: chance * launch.value - (1.0 - chance) * drop_cost(c, at),
        own: None,
        rolls,
    })
}

#[must_use]
pub fn launch_handoffs(c: &Context, carrier: &FieldPlayer) -> Vec<Activation> {
    if !c.skill_plans
        || !is_carrying(&c.board, carrier)
        || !c.available.allows(carrier.id, Action::Handoff)
    {
        return Vec::new();
    }
    c.board
        .ours()
        .iter()
        .filter_map(|mate| launch_handoff(c, carrier, mate))
        .collect()
}

fn picked_up_context<'a>(c: &Context<'a>, player: &FieldPlayer, pickup: &Route) -> Context<'a> {
    let after = Rc::new(holding(&c.board, player, pickup.to));
    let args = ContextArgs {
        board: Rc::clone(&after),
        w: Rc::clone(&c.w),
        available: c.available.clone(),
        skill_plans: true,
    };
    let fresh = context(args);
    let moved = found_on(&after, player);
    let plain = routes_for(
        &after,
        moved,
        Terms {
            extra_used: pickup.squares,
            ..Terms::default()
        },
    );
    let own = if fresh.team_reroll {
        with_team_reroll(&after, &plain, moved)
    } else {
        plain
    };
    Context {
        route_view: fresh.route_view.with(player.id, Rc::new(own)),
        ..fresh
    }
}

fn picks_up(c: &Context, player: &FieldPlayer) -> bool {
    c.skill_plans
        && standing(player)
        && can_carry(player)
        && c.available.allows(player.id, Action::Handoff)
        && c.board
            .ours()
            .iter()
            .any(|mate| is_launchable(c, mate, player))
}

fn hands_on_in_reach(c: &Context, player: &FieldPlayer, pickup: &Route) -> bool {
    let MovesLeft { normal, rushes } = moves_left(&c.board, player, pickup.squares);
    c.board.ours().iter().any(|mate| {
        distance(pickup.to, mate.at) <= normal + rushes + 1 && is_launchable(c, mate, player)
    })
}

struct BestHandoffs;

impl Family for BestHandoffs {
    type Key = u32;
    type Value = Option<Activation>;
}

fn best_handoff(c: &Context, player: &FieldPlayer, pickup: &Route) -> Option<Activation> {
    c.shared_memo()
        .get_or::<BestHandoffs>(c.board.serial_of(player), || {
            let picked = picked_up_context(c, player, pickup);
            let handoffs = launch_handoffs(&picked, found_on(&picked.board, player));
            handoffs
                .into_iter()
                .reduce(|best, plan| if plan.value > best.value { plan } else { best })
        })
}

#[must_use]
pub fn pickup_launches(c: &Context, player: &FieldPlayer) -> Vec<Activation> {
    pickup_launch(c, player).into_iter().collect()
}

fn pickup_launch(c: &Context, player: &FieldPlayer) -> Option<Activation> {
    let ball = loose_ball(&c.board).filter(|_| picks_up(c, player))?;
    let pickup = c.routes(player).get(ball).cloned()?;
    if !hands_on_in_reach(c, player, &pickup) {
        return None;
    }
    let best = best_handoff(c, player, &pickup)?;
    let Intent::Handoff { to, launcher, .. } = best.intent else {
        return None;
    };
    Some(Activation {
        player: player.clone(),
        action: Action::Handoff,
        tier: tier_for(pickup.chance(), c.w.pickup_min, Tier::Pickup),
        value: gamble(c, &pickup, c.w.pickup + pickup_pace(c, player) + best.value),
        own: None,
        rolls: pickup.rolls().into_iter().chain(best.rolls).collect(),
        intent: Intent::Handoff {
            to,
            route: Some(pickup),
            launcher,
        },
    })
}
