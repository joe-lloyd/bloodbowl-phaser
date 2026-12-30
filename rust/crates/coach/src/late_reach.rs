use domain::{
    skills::movement::move_allowance,
    square::Square,
    state::{player::Player, words::Action},
};

use crate::{
    available::Available,
    board::{BallView, Board, FieldPlayer, carrier_of, distance, first_ball, to_goal, to_goal_of},
    routes::{MovesLeft, moves_left},
};

const PASS_REACH: i32 = 13;

#[must_use]
pub fn next_turn_reach(player: &Player) -> i32 {
    move_allowance(player)
}

fn can_throw(player: &Player) -> bool {
    player.stats.pa > 0
}

fn can_their_carrier_score(board: &Board, carrier: &FieldPlayer, at: Square) -> bool {
    let turns = board.opponent_turns_left;
    let reach = turns * next_turn_reach(carrier);
    if to_goal_of(board, at, carrier.team) <= reach {
        return true;
    }
    let transfer = reach + if can_throw(carrier) { PASS_REACH } else { 1 };
    board.theirs().iter().any(|mate| {
        mate.id != carrier.id
            && mate.team == carrier.team
            && to_goal_of(board, mate.at, mate.team) <= turns * next_turn_reach(mate)
            && distance(at, mate.at) <= transfer
    })
}

#[must_use]
pub fn opponent_can_score(board: &Board) -> bool {
    let turns = board.opponent_turns_left;
    if turns == 0 {
        return false;
    }
    match first_ball(board) {
        BallView::None { .. } => false,
        BallView::Loose { at, .. } => board.theirs().iter().any(|player| {
            distance(player.at, *at) + to_goal_of(board, *at, player.team)
                <= turns * next_turn_reach(player)
        }),
        BallView::Carried { carrier, at, .. } => {
            carrier.team == board.us || can_their_carrier_score(board, carrier, *at)
        }
    }
}

#[must_use]
pub fn can_still_score(board: &Board, available: &Available) -> bool {
    let Some(carrier) = carrier_of(board).filter(|carrier| carrier.team == board.us) else {
        return can_score_without_carrier(board, available);
    };
    let own = if available.has(carrier.id) {
        all_moves(board, carrier)
    } else {
        0
    };
    let carry_reach = own + board.turns_left * next_turn_reach(carrier);
    to_goal(board, carrier.at) <= carry_reach
        || can_score_by_transfer(board, available, (carrier, carry_reach))
}

fn all_moves(board: &Board, player: &Player) -> i32 {
    let MovesLeft { normal, rushes } = moves_left(board, player, 0);
    normal + rushes
}

fn can_score_without_carrier(board: &Board, available: &Available) -> bool {
    if board.turns_left > 1 {
        return true;
    }
    let Some(at) = first_ball(board).at() else {
        return false;
    };
    board
        .ours()
        .iter()
        .filter(|player| available.has(player.id))
        .any(|player| {
            distance(player.at, at) + to_goal(board, at)
                <= all_moves(board, player) + board.turns_left * next_turn_reach(player)
        })
}

fn can_score_by_transfer(
    board: &Board,
    available: &Available,
    (carrier, carry_reach): (&FieldPlayer, i32),
) -> bool {
    let can_pass = can_throw(carrier) && available.allows(carrier.id, Action::Pass);
    let can_hand_off = available.allows(carrier.id, Action::Handoff);
    if board.turns_left == 0 && !can_pass && !can_hand_off {
        return false;
    }
    let is_thrown = if board.turns_left > 0 {
        can_throw(carrier)
    } else {
        can_pass
    };
    let transfer_reach = carry_reach + if is_thrown { PASS_REACH } else { 1 };
    board
        .ours()
        .iter()
        .filter(|mate| mate.id != carrier.id)
        .any(|mate| {
            let turns = board.turns_left + i32::from(available.has(mate.id));
            to_goal(board, mate.at) <= turns * next_turn_reach(mate)
                && distance(carrier.at, mate.at) <= transfer_reach
        })
}
