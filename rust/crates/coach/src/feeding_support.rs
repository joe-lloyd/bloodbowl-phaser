use alloc::vec::Vec;

use domain::{
    managers::movement_shared::movement_used, rules::bloodlust::is_thrall_lineman, skill::Skill,
    square::Square, state::words::Action,
};

use crate::{
    activation::{Activation, Intent, Role, Tier},
    activation_context::{Context, gamble},
    ball_activations::carrier_activations,
    board::{FieldPlayer, carrier_of, distance, neighbours, standing},
    feeding::{UnfedChanceArgs, has_bite_support, unfed_chance},
    routes::Route,
};

struct Feeding<'b> {
    vampire: &'b FieldPlayer,
    action: Action,
    at: Square,
    path: Vec<Square>,
    lost: f64,
}

struct Feed {
    tier: Tier,
    gain: f64,
}

fn feed_move(c: &Context, player: &FieldPlayer, (route, feed): (&Route, &Feed)) -> Activation {
    Activation {
        player: player.clone(),
        action: Action::Move,
        intent: Intent::Reposition {
            role: Role::Feed,
            route: route.clone(),
            partner: None,
        },
        tier: feed.tier,
        value: gamble(c, route, feed.gain),
        own: None,
        rolls: route.rolls(),
    }
}

fn thrall_moves(
    c: &Context,
    thrall: &FieldPlayer,
    (feeding, feed): (&Feeding, &Feed),
) -> Vec<Activation> {
    let routes = c.move_routes(thrall);
    let squares = neighbours(&c.board.game.format, feeding.at)
        .filter(|square| !feeding.path.contains(square));
    let moves = squares
        .filter_map(|square| routes.get(square))
        .map(|support| feed_move(c, thrall, (support, feed)));
    moves.filter(|plan| plan.value > 0.0).collect()
}

fn support_at(c: &Context, feeding: &Feeding) -> Vec<Activation> {
    let Feeding {
        vampire,
        action,
        at,
        lost,
        ..
    } = *feeding;
    let failure = unfed_chance(
        c,
        UnfedChanceArgs {
            player: vampire,
            action,
            at,
        },
    );
    if failure == 0.0 {
        return Vec::new();
    }
    let feed = Feed {
        tier: Tier::Prepare,
        gain: failure * lost,
    };
    let can_help = |mate: &&FieldPlayer| {
        standing(mate)
            && mate.id != vampire.id
            && is_thrall_lineman(mate)
            && c.available.allows(mate.id, Action::Move)
    };
    let thralls = c.board.ours().iter().filter(can_help);
    thralls
        .flat_map(|thrall| thrall_moves(c, thrall, (feeding, &feed)))
        .collect()
}

fn hit_path(plan: &Activation) -> Option<Vec<Square>> {
    let (Intent::Block { target } | Intent::Blitz { target, .. }) = &plan.intent else {
        return None;
    };
    let route = plan.intent.route().map(Route::path);
    Some(route.into_iter().flatten().chain([target.at]).collect())
}

#[must_use]
pub fn hit_feeding_support(
    c: &Context,
    plans: &[Activation],
    turn_left: impl Fn(&FieldPlayer) -> f64,
) -> Vec<Activation> {
    if !c.skill_plans {
        return Vec::new();
    }
    let does_thirst = |plan: &&Activation| plan.value > 0.0 && plan.player.has(Skill::Bloodlust);
    let support = |plan: &Activation| {
        let path = hit_path(plan)?;
        let player = &plan.player;
        let at = plan.intent.route().map_or(player.at, |route| route.to);
        let lost = c.turnover + turn_left(player);
        Some(support_at(
            c,
            &Feeding {
                vampire: player,
                action: plan.action,
                at,
                path,
                lost,
            },
        ))
    };
    plans
        .iter()
        .filter(does_thirst)
        .filter_map(support)
        .flatten()
        .collect()
}

fn thirsty_carrier<'b>(c: &'b Context) -> Option<&'b FieldPlayer> {
    carrier_of(&c.board).filter(|carrier| {
        c.skill_plans
            && carrier.team == c.board.us
            && carrier.has(Skill::Bloodlust)
            && c.available.allows(carrier.id, Action::Move)
    })
}

fn carrier_runs(c: &Context, carrier: &FieldPlayer) -> Vec<Route> {
    let plain = Context {
        skill_plans: false,
        ..c.clone()
    };
    let plans = carrier_activations(&plain, carrier)
        .into_iter()
        .filter(|plan| plan.value > 0.0);
    let route = |plan: Activation| {
        if let Intent::Score { route } | Intent::Carrier { route } = plan.intent {
            Some(route)
        } else {
            None
        }
    };
    plans.filter_map(route).collect()
}

#[must_use]
pub fn feeding_support_activations(c: &Context) -> Vec<Activation> {
    let Some(carrier) = thirsty_carrier(c) else {
        return Vec::new();
    };
    let lost = c.turnover + c.w.ball_loss;
    let support = |route: &Route| {
        support_at(
            c,
            &Feeding {
                vampire: carrier,
                action: Action::Move,
                at: route.to,
                path: route.path(),
                lost,
            },
        )
    };
    carrier_runs(c, carrier).iter().flat_map(support).collect()
}

#[must_use]
pub fn holds_feeding_support(c: &Context, player: &FieldPlayer) -> bool {
    if !is_thrall_lineman(player) || movement_used(c.board.game, player.id) == 0 {
        return false;
    }
    let runs = thirsty_carrier(c).map(|carrier| carrier_runs(c, carrier));
    runs.into_iter()
        .flatten()
        .any(|route| distance(player.at, route.to) == 1)
}

#[must_use]
pub fn hungry(c: &Context, player: &FieldPlayer) -> bool {
    let active = c
        .board
        .game
        .active
        .as_ref()
        .filter(|active| active.player == player.id);
    c.skill_plans
        && active.is_some_and(|active| active.bloodlust_unsated == Some(true))
        && carrier_of(&c.board).is_none_or(|carrier| carrier.id != player.id)
        && !has_bite_support(&c.board, player, player.at)
}

#[must_use]
pub fn feed_activations(c: &Context, player: &FieldPlayer) -> Vec<Activation> {
    if !hungry(c, player) {
        return Vec::new();
    }
    let routes = c.routes(player);
    let carrier = carrier_of(&c.board).map(|carrier| carrier.id);
    let thralls = c
        .board
        .ours()
        .iter()
        .filter(|mate| is_thrall_lineman(mate) && Some(mate.id) != carrier);
    let feed = Feed {
        tier: Tier::Support,
        gain: c.turnover,
    };
    let beside = thralls.flat_map(|thrall| neighbours(&c.board.game.format, thrall.at));
    beside
        .filter_map(|at| routes.get(at))
        .map(|route| feed_move(c, player, (route, &feed)))
        .collect()
}
