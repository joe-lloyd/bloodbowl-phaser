use alloc::{rc::Rc, vec::Vec};

use domain::{
    rules::{action_availability::team_mate_throw_spent, throw_teammate::team_mate_modes},
    skill::Skill,
    state::{
        player::Player,
        words::{Action, TeamMateMode},
    },
};

use crate::{
    activation::{Activation, Intent, Role, Tier},
    activation_context::{Context, ContextArgs, context, gamble},
    board::{FieldPlayer, carrier_of, distance, loose_ball, neighbours, standing},
    gate_activations::gate_chance,
    landings::{LandedBoard, Load, is_carrying, landed_board},
    order::by_id,
    routes::Route,
    teammate_activations::{BestLaunchArgs, best_launch, landing_for, throwable},
};

fn is_mode_left(c: &Context, mode: TeamMateMode) -> bool {
    let turn = &c.board.game.turn;
    match mode {
        TeamMateMode::Throw => !team_mate_throw_spent(&c.board.game.format, turn),
        TeamMateMode::Kick => !turn.has_kicked_team_mate,
    }
}

#[must_use]
pub fn ready_thrower(c: &Context, thrower: &FieldPlayer) -> bool {
    standing(thrower)
        && team_mate_modes(thrower).any(|mode| is_mode_left(c, mode))
        && c.available.has(thrower.id)
}

fn feed_square(c: &Context, thrower: &FieldPlayer, mate: &FieldPlayer) -> Option<Route> {
    let routes = c.move_routes(mate);
    let loose = loose_ball(&c.board);
    let open = neighbours(&c.board.game.format, thrower.at).filter(|at| Some(*at) != loose);
    let near = open.filter_map(|at| routes.get(at));
    near.reduce(|best, route| {
        if route.chance() > best.chance() {
            route
        } else {
            best
        }
    })
    .cloned()
}

fn feed_for(c: &Context, thrower: &FieldPlayer, mate: &FieldPlayer) -> Option<Activation> {
    let can_feed = throwable(thrower, mate)
        && c.available.allows(mate.id, Action::Move)
        && distance(mate.at, thrower.at) != 1;
    if !can_feed {
        return None;
    }
    let route = feed_square(c, thrower, mate)?;
    let load = if is_carrying(&c.board, mate) {
        Load::Ball
    } else {
        Load::Nothing
    };
    let LandedBoard { after, landed } = landed_board(&c.board, (mate, route.to), load);
    let after = Rc::new(after);
    let available = c.available.without(mate.id);
    let fed = context(ContextArgs {
        board: Rc::clone(&after),
        w: Rc::clone(&c.w),
        available,
        skill_plans: true,
    });
    let landing = landing_for(&fed, &landed);
    let plan = best_launch(
        &fed,
        BestLaunchArgs {
            thrower,
            mate: &landed,
            landing: &landing,
            route: None,
        },
    )?;
    if plan.value <= 0.0 {
        return None;
    }
    let steady = gate_chance(&plan, after.ours());
    Some(Activation {
        player: mate.clone(),
        action: Action::Move,
        tier: Tier::Prepare,
        value: gamble(c, &route, steady * plan.value),
        own: None,
        rolls: route.rolls(),
        intent: Intent::Reposition {
            role: Role::Throw,
            route,
            partner: Some(thrower.clone()),
        },
    })
}

fn launch_kind(mate: &Player) -> i32 {
    if mate.has(Skill::Swoop) {
        2
    } else {
        i32::from(mate.has(Skill::LethalFlight))
    }
}

fn feed_mates<'b>(
    c: &'b Context,
    thrower: &FieldPlayer,
) -> impl Iterator<Item = &'b FieldPlayer> + use<'b> {
    let carrier = carrier_of(&c.board);
    let holder = carrier.map(|carrier| carrier.id);
    let gap = |mate: &FieldPlayer| distance(mate.at, thrower.at);
    let others = c
        .board
        .ours()
        .iter()
        .filter(|mate| Some(mate.id) != holder && throwable(thrower, mate));
    let first = others.min_by(|a, b| {
        let by_kind = launch_kind(b).cmp(&launch_kind(a));
        by_kind
            .then_with(|| gap(a).cmp(&gap(b)))
            .then_with(|| by_id(a, b))
    });
    carrier.into_iter().chain(first)
}

#[must_use]
pub fn throw_feeds(c: &Context) -> Vec<Activation> {
    if !c.skill_plans {
        return Vec::new();
    }
    let throwers = c
        .board
        .ours()
        .iter()
        .filter(|thrower| ready_thrower(c, thrower));
    throwers
        .flat_map(|thrower| {
            feed_mates(c, thrower).filter_map(move |mate| feed_for(c, thrower, mate))
        })
        .collect()
}
