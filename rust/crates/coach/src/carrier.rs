use crate::{
    activation_context::{Context, Goal, crowd, gamble, threats},
    board::{Board, FieldPlayer, on_pitch, sideline_gap, standing, to_goal},
    board_memo::Family,
    cells::{Key, key},
    feeding::{UnfedChanceArgs, unfed_chance},
    late_plans::{exposure_cost, mark_risk},
    late_reach::next_turn_reach,
    routes::Route,
    teammate_activations::launch_ready,
    weights::Weights,
};
use alloc::vec::Vec;
use domain::{
    ids::PlayerId,
    managers::movement_shared::movement_used,
    rules::pitch_squares::{is_wall_square, obstacle_kind_at},
    square::Square,
    state::player::Player,
    state::words::Action,
};

const CORNERS: [Square; 4] = [
    Square::new(-1, -1),
    Square::new(-1, 1),
    Square::new(1, -1),
    Square::new(1, 1),
];
pub const CARRY_TURNS: i32 = 3;
fn shelters(board: &Board, at: Square) -> bool {
    let format = &board.game.format;
    is_wall_square(format, at) || obstacle_kind_at(format, at).is_some()
}

fn corner_held(board: &Board, corner: Square, carrier: &FieldPlayer) -> Option<bool> {
    if !on_pitch(&board.game.format, corner) {
        return Some(shelters(board, corner));
    }
    let there = board.occupant(corner)?;
    Some(there.team == board.us && standing(there) && there.id != carrier.id)
}

fn cage_corners(c: &Context, at: Square, carrier: &FieldPlayer) -> i32 {
    let is_free =
        |mate: &&FieldPlayer| mate.id != carrier.id && standing(mate) && c.available.has(mate.id);
    let does_reach = |mate: &FieldPlayer, corner| {
        let routes = c.move_routes(mate);
        routes
            .get(corner)
            .is_some_and(|route| gamble(c, route, c.w.cage_corner) > 0.0)
    };
    let mut used: Vec<PlayerId> = Vec::new();
    let mut cage = 0;
    for corner in CORNERS.map(|step| at.plus(step)) {
        if let Some(is_held) = corner_held(&c.board, corner, carrier) {
            cage += i32::from(is_held);
            continue;
        }
        let mut helpers = c
            .board
            .ours()
            .iter()
            .filter(is_free)
            .filter(|mate| !used.contains(&mate.id));
        if let Some(helper) = helpers.find(|mate| does_reach(mate, corner)) {
            used.push(helper.id);
            cage += 1;
        }
    }
    cage
}

fn sideline_cost(board: &Board, w: &Weights, at: Square) -> f64 {
    let edge = sideline_gap(board, at);
    if board.game.format.layout.has_walled_sidelines {
        return if edge == 0 { w.wall_side } else { 0.0 };
    }
    match edge {
        0 => w.sideline,
        1 => w.sideline / 3.0,
        _ => 0.0,
    }
}

struct Covers;

impl Family for Covers {
    type Key = (u32, Key);
    type Value = f64;
}

fn carrier_cover(c: &Context, at: Square, carrier: &FieldPlayer) -> f64 {
    let place = (c.board.serial_of(carrier), key(at));
    c.memo.get_or::<Covers>(place, || cover_of(c, at, carrier))
}

fn cover_of(c: &Context, at: Square, carrier: &FieldPlayer) -> f64 {
    let Context { board, w, .. } = c;
    if board.opponent_turns_left == 0 {
        return launch_ready(c, carrier, at);
    }
    let cage = cage_corners(c, at, carrier);
    let exposed = if cage >= 3 {
        0.0
    } else {
        1.0 - f64::from(cage) / 4.0
    };
    let marks = if w.cage_walk > 0.0 {
        mark_risk(c, carrier, at)
    } else {
        f64::from(board.marks_at(at))
    };
    -marks * w.carrier_marked - f64::from(threats(board, at)) * w.carrier_threat * exposed
        + f64::from(cage.min(4)) * w.cage_corner
        - sideline_cost(board, w, at)
        - exposure_cost(c, carrier, at)
        + launch_ready(c, carrier, at)
}

#[must_use]
pub fn carrier_square(c: &Context, at: Square, carrier: &FieldPlayer) -> f64 {
    let is_waiting = c.board.turns_left == 0 || c.goal == Goal::Protect;
    let progress = if is_waiting {
        0.0
    } else {
        c.w.advance * c.urgency
    };
    -f64::from(to_goal(&c.board, at)) * progress + carrier_cover(c, at, carrier)
}

pub(super) fn pressure(c: &Context, carrier: &FieldPlayer) -> f64 {
    (-carrier_cover(c, carrier.at, carrier)).max(0.0)
}

pub(super) fn space_gain(c: &Context, carrier: &FieldPlayer, mate: &FieldPlayer) -> f64 {
    if c.board.turns_left == 0 {
        return 0.0;
    }
    let pressed = crowd(&c.board, carrier.at);
    f64::from((pressed - crowd(&c.board, mate.at)).max(0)) * c.w.sideways
}

#[must_use]
pub fn pace_worth(c: &Context, faster: i32, turns: i32) -> f64 {
    if c.goal == Goal::Protect {
        return 0.0;
    }
    c.w.carrier_pace * f64::from(faster) * f64::from(c.board.turns_left.min(turns))
}

pub(super) fn handover_pace(c: &Context, from: &Player, to: &Player) -> f64 {
    pace_worth(c, next_turn_reach(to) - next_turn_reach(from), CARRY_TURNS)
}

pub(super) fn best_score(c: &Context, carrier: &FieldPlayer) -> Option<(Route, f64)> {
    let routes = c.routes(carrier);
    let scoring = routes
        .iter()
        .filter(|route| to_goal(&c.board, route.to) == 0);
    let priced = scoring.map(|route| {
        let unfed = unfed_chance(
            c,
            UnfedChanceArgs {
                player: carrier,
                action: Action::Move,
                at: route.to,
            },
        );
        (route, route.chance() * (1.0 - unfed))
    });
    let best = priced.reduce(|best, next| {
        let is_better = best
            .1
            .total_cmp(&next.1)
            .then_with(|| next.0.squares.cmp(&best.0.squares))
            .is_lt();
        if is_better { next } else { best }
    });
    best.map(|(route, success)| (route.clone(), success))
}

pub(super) fn is_underway(board: &Board, carrier: &Player) -> bool {
    movement_used(board.game, carrier.id) > 0
        && board
            .game
            .active
            .as_ref()
            .is_some_and(|active| active.player == carrier.id)
}
