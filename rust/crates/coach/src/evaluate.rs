use alloc::rc::Rc;

use domain::{
    ids::TeamId,
    managers::turn_manager::get_turn_number,
    rules::team_rerolls::team_rerolls_left,
    square::Square,
    state::{
        player::Player,
        words::{MatchType, Phase, Status},
    },
};

use crate::{
    ball_fight::ball_fight,
    board::{
        BallView, Board, Centre, FieldPlayer, POINTS_PER_TOUCHDOWN, distance, pitch_centre,
        standing, to_goal, to_goal_of,
    },
    chomp_pin::pin_hold,
    evaluation_weights::{
        DEATHBOWL_HAND_OVER_WEIGHTS, EVALUATION_WEIGHTS, EvaluationWeights, Features,
        HAND_OVER_RESTART, HAND_OVER_WEIGHTS,
    },
    late_reach::next_turn_reach,
    squads::{HalvesLeft, gone_worth},
};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Receiver {
    Us,
    Them,
}

const CENTRE_REACH: f64 = 2.0;
const FARTHEST: i32 = 10;

const DEATHBOWL_WEIGHTS: EvaluationWeights = EvaluationWeights {
    features: Features {
        leader_gap: 0.1,
        centre: 0.03,
        ..EVALUATION_WEIGHTS.features
    },
    ..EVALUATION_WEIGHTS
};

fn count<'p>(players: impl Iterator<Item = &'p Player>, test: impl Fn(&Player) -> bool) -> f64 {
    f64::from(players.map(|player| i32::from(test(player))).sum::<i32>())
}

fn count_on(players: &[FieldPlayer], test: impl Fn(&FieldPlayer) -> bool) -> f64 {
    f64::from(
        players
            .iter()
            .map(|player| i32::from(test(player)))
            .sum::<i32>(),
    )
}

fn rival_count(board: &Board) -> f64 {
    f64::from(u32::try_from(board.rivals.len()).unwrap_or(1))
}

fn mean_over_rivals(board: &Board, worth: impl Fn(TeamId) -> f64) -> f64 {
    board
        .rivals
        .iter()
        .fold(0.0, |sum, seat| sum + worth(seat.team))
        / rival_count(board)
}

fn out_count(board: &Board, team: TeamId) -> f64 {
    let is_out =
        |player: &Player| matches!(player.status, Status::Ko | Status::Injured | Status::Dead);
    count(board.game.squad(team), is_out)
}

fn in_reach(board: &Board, carrier: &FieldPlayer, steps: i32) -> f64 {
    let is_near = if steps <= next_turn_reach(carrier) {
        1.0
    } else {
        0.0
    };
    is_near * (1.0 - pin_hold(board, carrier))
}

fn our_carrier(board: &Board, carrier: &FieldPlayer, f: &mut Features) {
    let at = carrier.at;
    let steps = to_goal(board, at);
    let is_corner = |mate: &FieldPlayer| {
        standing(mate) && mate.at.x.abs_diff(at.x) == 1 && mate.at.y.abs_diff(at.y) == 1
    };
    f.ours += 1.0;
    f.ours_turns += f.turns;
    f.ours_to_goal += f64::from(steps) / board.goal_scale;
    f.ours_marks += f64::from(board.marks_at(at));
    f.ours_corners += count_on(board.ours(), is_corner);
    f.ours_in_reach += in_reach(board, carrier, steps);
}

fn their_carrier(board: &Board, carrier: &FieldPlayer, f: &mut Features) {
    let at = carrier.at;
    let steps = to_goal_of(board, at, carrier.team);
    f.theirs += 1.0;
    f.theirs_turns += f.turns;
    f.theirs_to_goal += f64::from(steps) / board.goal_scale;
    f.theirs_markers += count_on(board.ours(), |mate| {
        standing(mate) && distance(mate.at, at) == 1
    });
    f.theirs_in_reach += in_reach(board, carrier, steps);
}

fn nearest(players: &[FieldPlayer], at: Square) -> i32 {
    let able = players.iter().filter(|player| standing(player));
    able.fold(FARTHEST, |nearest, player| {
        nearest.min(distance(player.at, at))
    })
}

fn ball_features(board: &Board, ball: &BallView, f: &mut Features) {
    match ball {
        BallView::None { .. } => {}
        BallView::Loose { at, .. } => {
            f.loose += 1.0;
            f.loose_nearer +=
                f64::from(nearest(board.theirs(), *at) - nearest(board.ours(), *at)) / 10.0;
        }
        BallView::Carried { carrier, .. } if to_goal_of(board, carrier.at, carrier.team) == 0 => {}
        BallView::Carried { carrier, .. } if carrier.team == board.us => {
            our_carrier(board, carrier, f);
        }
        BallView::Carried { carrier, .. } => their_carrier(board, carrier, f),
    }
}

fn near_centre(board: &Board, players: &[FieldPlayer]) -> f64 {
    let Centre { x, y } = pitch_centre(&board.game.format);
    let away = |at: Square| (f64::from(at.x) - x).abs().max((f64::from(at.y) - y).abs());
    count_on(players, |player| {
        standing(player) && away(player.at) <= CENTRE_REACH
    })
}

fn arena_features(board: &Board, f: &mut Features) {
    let points = |team| {
        f64::from(
            board
                .game
                .points
                .as_ref()
                .map_or(0, |points| points.count(team)),
        )
    };
    let ours = points(board.us);
    let top = board
        .rivals
        .iter()
        .fold(ours, |top, seat| top.max(points(seat.team)));
    f.leader_gap = (ours - top) / POINTS_PER_TOUCHDOWN;
    f.mean_gap = (ours - mean_over_rivals(board, points)) / POINTS_PER_TOUCHDOWN;
    f.centre =
        near_centre(board, board.ours()) - near_centre(board, board.theirs()) / rival_count(board);
}

fn turns_per_half(board: &Board) -> i32 {
    board.game.format.rules.turns_per_half
}

fn half_left(board: &Board) -> f64 {
    let left = (turns_per_half(board) - get_turn_number(board.game, board.us)).max(0);
    f64::from(left) / f64::from(turns_per_half(board))
}

fn clock_features(board: &Board, f: &mut Features) {
    let left = HalvesLeft {
        this_half: half_left(board),
        next_half: if board.half2 { 0.0 } else { 1.0 },
    };
    if left.this_half <= 0.0 {
        f.ours_at_end = f.ours;
        f.ours_in_reach_at_end = f.ours_in_reach;
        f.ours_to_goal_at_end = f.ours_to_goal;
    }
    f.gone_ours = gone_worth(board.game, board.us, left);
    f.gone_theirs = mean_over_rivals(board, |team| gone_worth(board.game, team, left));
    f.drive_over = if board.game.phase == Phase::Play {
        0.0
    } else {
        1.0
    };
}

#[must_use]
pub fn features(board: &Rc<Board>) -> Features {
    let game = board.game;
    let rerolls = |team| {
        f64::from(
            game.find_team(team)
                .map_or(0, |team| team_rerolls_left(game, team)),
        )
    };
    let mut f = Features {
        half2: if board.half2 { 1.0 } else { 0.0 },
        turns: f64::from(board.turns_left) / f64::from(turns_per_half(board)),
        lead: board.lead,
        standing_ours: count_on(board.ours(), |player| standing(player)),
        standing_theirs: count_on(board.theirs(), |player| standing(player)) / rival_count(board),
        out_ours: out_count(board, board.us),
        out_theirs: mean_over_rivals(board, |team| out_count(board, team)),
        rerolls_ours: f64::from(board.rerolls),
        rerolls_theirs: mean_over_rivals(board, rerolls),
        ..Features::default()
    };
    for ball in board.balls.iter() {
        ball_features(board, ball, &mut f);
    }
    clock_features(board, &mut f);
    if board.rivals.len() > 1 {
        arena_features(board, &mut f);
    }
    if game.phase == Phase::Play {
        ball_fight(board, &f)
    } else {
        f
    }
}

#[must_use]
pub const fn evaluation_weights_for(game_type: MatchType) -> &'static EvaluationWeights {
    match game_type {
        MatchType::Sevens
        | MatchType::GutterBowl
        | MatchType::StreetBowl
        | MatchType::BeachBowl => &EVALUATION_WEIGHTS,
        MatchType::Deathbowl => &DEATHBOWL_WEIGHTS,
    }
}

#[must_use]
pub fn evaluate_with(board: &Rc<Board>, w: &EvaluationWeights) -> f64 {
    w.weigh(&features(board), board.lead + w.bias)
}

#[must_use]
pub fn evaluate(board: &Rc<Board>) -> f64 {
    evaluate_with(board, evaluation_weights_for(board.game.format.game_type))
}

#[must_use]
pub fn hand_over_score(board: &Rc<Board>) -> Option<f64> {
    let is_arena = board.game.format.game_type == MatchType::Deathbowl;
    if !is_arena && board.rivals.len() != 1 {
        return None;
    }
    if board.game.phase == Phase::GameOver {
        return Some(board.lead);
    }
    Some(evaluate_with(
        board,
        if is_arena {
            &DEATHBOWL_HAND_OVER_WEIGHTS
        } else {
            &HAND_OVER_WEIGHTS
        },
    ))
}

fn restart_left(board: &Board, receiver: Option<Receiver>) -> f64 {
    let left = half_left(board);
    match receiver.filter(|_| left < 1.0) {
        None => 0.0,
        Some(Receiver::Us) => left,
        Some(Receiver::Them) => -left,
    }
}

#[must_use]
pub fn drive_over_score(board: &Rc<Board>, receiver: Option<Receiver>) -> Option<f64> {
    let value = hand_over_score(board)?;
    if board.game.phase == Phase::GameOver || board.game.format.game_type == MatchType::Deathbowl {
        return Some(value);
    }
    Some(value + HAND_OVER_RESTART * restart_left(board, receiver))
}
