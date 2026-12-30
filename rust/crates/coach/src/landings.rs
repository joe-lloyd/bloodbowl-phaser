use alloc::rc::Rc;

use domain::{
    rules::{
        pass_range::{PassType, range_value},
        roll_preview::{PickupTargetArgs, pickup_target},
    },
    skills::reroll_arbiter::skill_reroll_available,
    square::Square,
    state::{player::Player, words::Action},
};

use crate::{
    activation_context::{Context, Goal, gamble, threats},
    block_activations::{BlockFromArgs, block_from, hit_value, target_value},
    board::{BallView, Board, FieldPlayer, carrier_of, distance, first_ball, map_balls, to_goal},
    board_memo::Family,
    cells::{Key, key},
    chance::{RollKind, RollTarget, chain, rerolls_for},
    late_plans::{ScoringValueArgs, scoring_value_at},
    late_reach::next_turn_reach,
    routes::{MovesLeft, Route, Terms, moves_left, routes_for, with_team_reroll},
};

const SKETCHED_RUN: f64 = 0.5;
const RECEIVER_SHARE: f64 = 0.4;

pub struct LandedBoard<'a> {
    pub after: Board<'a>,
    pub landed: FieldPlayer,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Load {
    Ball,
    Nothing,
}

#[must_use]
pub fn landed_board<'a>(
    board: &Board<'a>,
    (mate, at): (&FieldPlayer, Square),
    load: Load,
) -> LandedBoard<'a> {
    let landed = mate.moved(at);
    let change = |ball: &BallView| match ball {
        BallView::Carried { id, carrier, .. } if carrier.id == mate.id => match load {
            Load::Ball => BallView::Carried {
                id: *id,
                at,
                carrier: landed.clone(),
            },
            Load::Nothing => BallView::Loose { id: *id, at },
        },
        BallView::Carried { .. } | BallView::Loose { .. } | BallView::None { .. } => ball.clone(),
    };
    let mut after = board.with_players(core::slice::from_ref(&landed));
    after.balls = map_balls(board, change);
    LandedBoard { after, landed }
}

#[must_use]
pub fn is_carrying(board: &Board, mate: &Player) -> bool {
    carrier_of(board).is_some_and(|carrier| carrier.id == mate.id)
}

fn carrier_standing(c: &Context, at: Square) -> f64 {
    let Context { board, w, .. } = c;
    let progress = if board.turns_left == 0 || c.goal == Goal::Protect {
        0.0
    } else {
        w.advance * c.urgency
    };
    -f64::from(to_goal(board, at)) * progress
        - f64::from(board.marks_at(at)) * w.carrier_marked
        - f64::from(threats(board, at)) * w.carrier_threat
}

fn better_standing(c: &Context, mate: &FieldPlayer, at: Square) -> f64 {
    carrier_standing(c, at) - carrier_standing(c, mate.at)
}

fn landing_or_score(c: &Context, at: Square, stay: impl FnOnce(i32) -> f64) -> f64 {
    let goal = to_goal(&c.board, at);
    if goal == 0 { c.w.touchdown } else { stay(goal) }
}

#[must_use]
pub fn carrier_sketch(c: &Context, mate: &FieldPlayer, at: Square) -> f64 {
    landing_or_score(c, at, |goal| {
        let stand = better_standing(c, mate, at);
        let does_run = goal <= next_turn_reach(mate) && c.available.has(mate.id);
        if does_run {
            stand.max(c.w.touchdown * SKETCHED_RUN)
        } else {
            stand
        }
    })
}

struct LandedRuns;

impl Family for LandedRuns {
    type Key = (u32, Key, bool);
    type Value = Rc<[f64]>;
}

fn landed_runs(c: &Context, mate: &FieldPlayer, at: Square) -> Rc<[f64]> {
    let place = (c.board.serial_of(mate), key(at), c.team_reroll);
    c.board.memo.get_or::<LandedRuns>(place, || {
        let LandedBoard { after, landed } = landed_board(&c.board, (mate, at), Load::Ball);
        let plain = routes_for(&after, &landed, Terms::default());
        let routes = if c.team_reroll {
            with_team_reroll(&after, &plain, &landed)
        } else {
            plain
        };
        routes
            .iter()
            .filter(|route| to_goal(&c.board, route.to) == 0)
            .map(Route::chance)
            .collect()
    })
}

#[must_use]
pub fn carrier_landing(c: &Context, mate: &FieldPlayer, at: Square) -> f64 {
    let price =
        |chance: &f64| scoring_value_at(c, at, &ScoringValueArgs::of(mate, *chance, c.w.ball_loss));
    landing_or_score(c, at, |goal| {
        let stand = better_standing(c, mate, at);
        let MovesLeft { normal, rushes } = moves_left(&c.board, mate, 0);
        if goal > normal + rushes || !c.available.has(mate.id) {
            return stand;
        }
        landed_runs(c, mate, at)
            .iter()
            .map(price)
            .fold(stand, f64::max)
    })
}

fn best_pickup(c: &Context, mate: &FieldPlayer, ball: Square) -> f64 {
    let args = PickupTargetArgs {
        player: mate,
        square: ball,
        opponents: c.board.theirs(),
    };
    let roll = RollTarget::of(RollKind::Pickup, pickup_target(c.board.game, &args));
    chain(
        &[roll],
        &rerolls_for(mate, |skill| {
            skill_reroll_available(c.board.game, mate.id, skill)
        }),
    )
}

fn loose_ball_landing(c: &Context, (mate, at): (&FieldPlayer, Square), ball: Square) -> f64 {
    let board = &c.board;
    let MovesLeft { normal, rushes } = moves_left(board, mate, 0);
    if at == ball || distance(at, ball) > normal + rushes || !c.available.has(mate.id) {
        return 0.0;
    }
    let here = c.plain_routes(mate).get(ball).map_or(0.0, Route::chance);
    if here >= best_pickup(c, mate, ball) {
        return 0.0;
    }
    let LandedBoard { after, landed } = landed_board(board, (mate, at), Load::Nothing);
    let there = routes_for(&after, &landed, Terms::default())
        .get(ball)
        .map_or(0.0, Route::chance);
    (there - here).max(0.0) * c.w.pickup
}

fn receiver_landing(c: &Context, (mate, at): (&FieldPlayer, Square), carrier: &FieldPlayer) -> f64 {
    let board = &c.board;
    let does_reach_goal = to_goal(board, at) == 0 && to_goal(board, mate.at) != 0;
    if !does_reach_goal || board.marks_at(at) != 0 || !c.available.allows(carrier.id, Action::Pass)
    {
        return 0.0;
    }
    match range_value(carrier.at, at) {
        Some(PassType::QuickPass | PassType::ShortPass | PassType::LongPass) => {
            c.w.touchdown * RECEIVER_SHARE
        }
        Some(PassType::LongBomb) | None => 0.0,
    }
}

fn landed_blitz(c: &Context, (mate, at): (&FieldPlayer, Square), carrier: &FieldPlayer) -> f64 {
    if !c.available.allows(mate.id, Action::Blitz) {
        return 0.0;
    }
    let LandedBoard { after, landed } = landed_board(&c.board, (mate, at), Load::Nothing);
    let there = Context {
        board: Rc::new(after),
        ..c.clone()
    };
    let args = BlockFromArgs {
        attacker: &landed,
        target: carrier,
        from: at,
        helper: None,
        is_blitz: true,
    };
    let hit = block_from(&there, &args);
    gamble(
        c,
        1.0 - hit.attacker_down,
        hit_value(c, &hit, target_value(c, &landed, carrier)),
    )
}

fn landing_support(c: &Context, (mate, at): (&FieldPlayer, Square)) -> f64 {
    match first_ball(&c.board) {
        BallView::Loose { at: ball, .. } => loose_ball_landing(c, (mate, at), *ball),
        BallView::None { .. } => 0.0,
        BallView::Carried { carrier, .. } if carrier.team == c.board.us => {
            receiver_landing(c, (mate, at), carrier)
        }
        BallView::Carried { carrier, .. }
            if !carrier.at.is_beside(at) || carrier.at.is_beside(mate.at) =>
        {
            0.0
        }
        BallView::Carried { carrier, .. } => {
            c.w.mark_carrier.max(landed_blitz(c, (mate, at), carrier))
        }
    }
}

struct Supports;

impl Family for Supports {
    type Key = (u32, Key);
    type Value = f64;
}

#[must_use]
pub fn support_landing(c: &Context, mate: &FieldPlayer, at: Square) -> f64 {
    let place = (c.board.serial_of(mate), key(at));
    c.shared_memo()
        .get_or::<Supports>(place, || landing_support(c, (mate, at)))
}
