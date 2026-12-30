use domain::{
    commands::{Command, LendAssists},
    ids::TeamId,
    state::questions::{AssistSide, CrossAssistQuestion, ReserveMoveQuestion},
};

use crate::{
    board::{Board, pitch_centre},
    candidates::Candidate,
    decision_picks::{best, first},
    exact::hypot,
};

fn points_of(board: &Board, team: TeamId) -> i32 {
    board
        .game
        .points
        .as_ref()
        .map_or(0, |points| points.count(team))
}

fn does_lead(board: &Board, team: TeamId) -> bool {
    let own = points_of(board, team);
    let teams = || {
        [board.us]
            .into_iter()
            .chain(board.rivals.iter().map(|seat| seat.team))
    };
    let points = || teams().map(|team| points_of(board, team));
    let (top, bottom) = (points().max().unwrap_or(0), points().min().unwrap_or(0));
    top != bottom && own == top && teams().any(|held| held == team)
}

fn side_to_lend(board: &Board, pending: &CrossAssistQuestion) -> Option<AssistSide> {
    let team_of = |player| board.game.find(player).map(|player| player.team);
    let (attacker, defender) = (team_of(pending.attacker)?, team_of(pending.defender)?);
    let (side, helped) = if points_of(board, defender) > points_of(board, attacker) {
        (AssistSide::Attacker, attacker)
    } else {
        (AssistSide::Defender, defender)
    };
    (!does_lead(board, helped)).then_some(side)
}

fn helped_side(lent: &LendAssists) -> Option<AssistSide> {
    if !lent.to_attacker.is_empty() {
        return Some(AssistSide::Attacker);
    }
    (!lent.to_defender.is_empty()).then_some(AssistSide::Defender)
}

#[must_use]
pub fn cross_assist_choice(
    board: &Board,
    pending: &CrossAssistQuestion,
    candidates: &[Candidate],
) -> Option<usize> {
    let side = side_to_lend(board, pending);
    let lending = |wanted| {
        first(
            candidates,
            |command| matches!(command, Command::LendAssists(lent) if helped_side(lent) == wanted),
        )
    };
    side.and_then(|side| lending(Some(side)))
        .or_else(|| lending(None))
}

#[must_use]
pub fn reserve_choice(
    board: &Board,
    pending: &ReserveMoveQuestion,
    candidates: &[Candidate],
) -> Option<usize> {
    let centre = pitch_centre(&board.game.format);
    let strength = |player| {
        let known = board
            .game
            .find(player)
            .filter(|player| pending.players.contains(&player.id));
        known.map_or(0.0, |player| f64::from(player.stats.st))
    };
    best(candidates, |command| {
        let Command::MoveReserve(reserve) = command else {
            return None;
        };
        let away = hypot(
            f64::from(reserve.x) - centre.x,
            f64::from(reserve.y) - centre.y,
        );
        Some(strength(reserve.player) * 100.0 - away)
    })
}
