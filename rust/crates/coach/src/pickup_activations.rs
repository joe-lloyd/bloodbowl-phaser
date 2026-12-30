use alloc::{rc::Rc, vec::Vec};

use domain::{
    deathbowl::points::points_for,
    events::PointsReason,
    ids::PlayerId,
    kickoff::drive_effects::with_drive_modifiers,
    skill::Skill,
    skills::{movement::stand_up_cost, reroll_arbiter::skill_reroll_available},
    square::Square,
    state::{
        player::Player,
        words::{Action, Status},
    },
};

use crate::{
    activation::{Activation, Intent, Tier},
    activation_context::{Bet, Context, gamble, tier_for},
    ball_activations::{CARRY_TURNS, pace_worth},
    board::{FieldPlayer, can_carry, loose_ball, standing, to_goal},
    board_memo::Family,
    chance::{Outcome, RollTarget, Sequence, Stage, sequence_outcome},
    feeding::{FeedingCostArgs, UnfedChanceArgs, feeding_cost, unfed_chance},
    late_reach::next_turn_reach,
    routes::{MovesLeft, Route, Terms, moves_left, routes_for},
};

struct Quickest;

impl Family for Quickest {
    type Key = ();
    type Value = i32;
}

fn could_pick_up(c: &Context, player: &FieldPlayer, ball: Square) -> bool {
    standing(player)
        && can_carry(player)
        && c.available.has(player.id)
        && c.routes(player).has(ball)
}

fn quickest(c: &Context) -> i32 {
    c.shared_memo().get_or::<Quickest>((), || {
        let Some(ball) = loose_ball(&c.board) else {
            return 0;
        };
        let able = c
            .board
            .ours()
            .iter()
            .filter(|player| could_pick_up(c, player, ball));
        able.map(|player| next_turn_reach(player))
            .max()
            .unwrap_or(0)
    })
}

#[must_use]
pub fn pickup_pace(c: &Context, player: &Player) -> f64 {
    let own = next_turn_reach(player);
    pace_worth(
        c,
        own - quickest(c).max(own),
        if player.has(Skill::MyBall) {
            CARRY_TURNS
        } else {
            1
        },
    )
}

#[derive(Clone, Copy)]
struct Ending {
    to: Square,
    outcome: Outcome,
}

struct Endings;

impl Family for Endings {
    type Key = PlayerId;
    type Value = Rc<[Ending]>;
}

fn runs_after(c: &Context, player: &FieldPlayer, pickup: &Route) -> Vec<Route> {
    let board = &c.board;
    let MovesLeft { normal, rushes } = moves_left(board, player, 0);
    if to_goal(board, pickup.to) > normal + rushes - pickup.squares {
        return Vec::new();
    }
    let risen = if player.is(Status::Prone) {
        stand_up_cost(&with_drive_modifiers(board.game, player))
    } else {
        0
    };
    let moved = player.changed(|player| {
        player.now.status = Status::Active;
        player.now.at = Some(pickup.to);
    });
    let after = board.with_players(core::slice::from_ref(&moved));
    let routes = routes_for(
        &after,
        &moved,
        Terms {
            extra_used: pickup.squares + risen,
            ..Terms::default()
        },
    );
    let mut runs: Vec<Route> = routes
        .iter()
        .filter(|route| to_goal(board, route.to) == 0)
        .cloned()
        .collect();
    if to_goal(board, pickup.to) == 0 {
        runs.push(Route::standing(pickup.to, pickup.chance()));
    }
    runs
}

fn endings_of(c: &Context, player: &FieldPlayer, pickup: &Route) -> Rc<[Ending]> {
    let first = pickup.rolls();
    let mut known: Vec<(Vec<RollTarget>, Outcome)> = Vec::new();
    let mut outcome_after = |run: Vec<RollTarget>| {
        if let Some((_, outcome)) = known.iter().find(|(rolls, _)| *rolls == run) {
            return *outcome;
        }
        let rolls: Vec<RollTarget> = first.iter().chain(&run).copied().collect();
        let sequence = Sequence {
            stages: &[Stage {
                player,
                rolls: &rolls,
            }],
            team_reroll: c.team_reroll,
        };
        let outcome = sequence_outcome(sequence, |_, skill| {
            skill_reroll_available(c.board.game, player.id, skill)
        });
        known.push((run, outcome));
        outcome
    };
    let runs = runs_after(c, player, pickup).into_iter();
    runs.map(|run| Ending {
        to: run.to,
        outcome: outcome_after(run.rolls()),
    })
    .collect()
}

fn ending_value(c: &Context, player: &FieldPlayer, ending: &Ending) -> f64 {
    let Ending {
        to,
        outcome: Outcome { success, held },
    } = *ending;
    let bet = Bet {
        chance: success,
        falls: (1.0 - success - held).max(0.0),
    };
    let unfed = unfed_chance(
        c,
        UnfedChanceArgs {
            player,
            action: Action::Move,
            at: to,
        },
    );
    let fed = FeedingCostArgs {
        player,
        action: Action::Move,
        at: to,
        carrying: Some(true),
    };
    gamble(c, bet, (1.0 - unfed) * c.w.touchdown) - feeding_cost(c, fed)
}

fn score_after(c: &Context, player: &FieldPlayer, pickup: &Route) -> f64 {
    let endings = c
        .shared_memo()
        .get_or::<Endings>(player.id, || endings_of(c, player, pickup));
    endings
        .iter()
        .map(|ending| ending_value(c, player, ending))
        .fold(f64::NEG_INFINITY, f64::max)
}

#[must_use]
pub fn pickup_score_value(c: &Context, player: &FieldPlayer) -> f64 {
    let routes = c.routes(player);
    let pickup = loose_ball(&c.board).and_then(|ball| routes.get(ball));
    pickup.map_or(f64::NEG_INFINITY, |pickup| score_after(c, player, pickup))
}

#[must_use]
pub fn pickup_activation(c: &Context, player: &FieldPlayer) -> Vec<Activation> {
    pickup_plan(c, player).into_iter().collect()
}

fn pickup_plan(c: &Context, player: &FieldPlayer) -> Option<Activation> {
    let ball = loose_ball(&c.board).filter(|_| can_carry(player))?;
    let route = c.routes(player).get(ball).cloned()?;
    let point = c.w.point * f64::from(points_for(PointsReason::PickUp));
    let plain = gamble(c, &route, c.w.pickup + pickup_pace(c, player) + point);
    Some(Activation {
        player: player.clone(),
        action: Action::Move,
        tier: tier_for(route.chance(), c.w.pickup_min, Tier::Pickup),
        value: plain.max(score_after(c, player, &route)),
        own: None,
        rolls: route.rolls(),
        intent: Intent::Pickup { route },
    })
}
