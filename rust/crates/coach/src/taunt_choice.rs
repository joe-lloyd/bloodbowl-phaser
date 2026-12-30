use domain::{
    ids::PlayerId,
    square::Square,
    state::{questions::ReactionQuestion, words::AfterPush},
};

use crate::{
    activation_context::Context,
    block_choices::is_blitzing,
    board::{BallView, FieldPlayer, carried_by, to_goal_of},
    wrestle::{Matchup, block_faces},
};

fn near(at: Square, ball: Square) -> f64 {
    if at.is_beside(ball) { 1.0 } else { 0.0 }
}

fn still_marking(c: &Context, attacker: &FieldPlayer, own: &FieldPlayer) -> f64 {
    let matchup = Matchup {
        is_blitz: is_blitzing(&c.board),
        ..Matchup::of(attacker, own)
    };
    1.0 - block_faces(&c.board, &matchup).push.knockdown
}

fn draw_carrier(
    c: &Context,
    (own, attacker): (&FieldPlayer, &FieldPlayer),
    pending: &ReactionQuestion,
) -> bool {
    let board = &c.board;
    let left = to_goal_of(board, own.at, attacker.team);
    if left == 0 {
        return false;
    }
    let markers = || {
        board
            .ours()
            .iter()
            .filter(|mate| mate.id != own.id && mate.has_tackle_zone())
    };
    let marks = |at: Square| markers().fold(0.0, |count, mate| count + near(at, mate.at));
    let retreat = f64::from(left - to_goal_of(board, attacker.at, attacker.team));
    let does_stand = pending.after_push == Some(AfterPush::Standing) && own.has_tackle_zone();
    let marking = if does_stand {
        still_marking(c, attacker, own)
    } else {
        0.0
    };
    let added = marks(own.at) + marking - marks(attacker.at);
    added * c.w.mark_carrier + retreat * c.w.advance > 0.0
}

fn draw_blocker(c: &Context, own: &FieldPlayer, attacker: &FieldPlayer) -> bool {
    let worth = |ball: &BallView| {
        let at = ball.at()?;
        let carrier = ball.carrier();
        if carrier.is_some_and(|carrier| carrier.id == own.id) {
            return None;
        }
        let is_theirs = carrier.is_some_and(|carrier| carrier.team == attacker.team);
        let weight = if is_theirs {
            c.w.cage_break
        } else {
            c.w.carrier_marked
        };
        Some((near(attacker.at, at) - near(own.at, at)) * weight)
    };
    c.board
        .balls
        .iter()
        .filter_map(worth)
        .fold(0.0, |gain, worth| gain + worth)
        > 0.0
}

#[must_use]
pub fn taunts(c: &Context, pending: &ReactionQuestion) -> Option<bool> {
    let board = &c.board;
    let own = board.ours().iter().find(|own| own.id == pending.player)?;
    let active = || board.game.active.as_ref().map(|active| active.player);
    let attacker: PlayerId = pending.opponent.or_else(active)?;
    let attacker = board.theirs().iter().find(|rival| rival.id == attacker)?;
    Some(if carried_by(board, attacker.id).is_some() {
        draw_carrier(c, (own, attacker), pending)
    } else {
        draw_blocker(c, own, attacker)
    })
}
