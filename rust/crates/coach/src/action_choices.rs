use domain::{
    commands::Command,
    managers::turn_manager::get_turn_number,
    rules::roll_preview::intercept_need,
    state::questions::{FoulAssistsQuestion, InterceptionQuestion},
};

use crate::{
    activation_context::Context,
    candidates::Candidate,
    chance::d6,
    decision_picks::best,
    foul_activations::{FoulAssists, foul_odds, foul_value},
    late_plans::reaches_goal,
    player_worth::Valuer,
};

#[must_use]
pub fn interception_choice(
    Valuer { board, w }: Valuer,
    pending: &InterceptionQuestion,
    candidates: &[Candidate],
) -> Option<usize> {
    let game = board.game;
    let does_our_turn_come = get_turn_number(game, board.us) < game.format.rules.turns_per_half;
    let attempt = |player| {
        let offer = pending
            .candidates
            .iter()
            .rfind(|offer| offer.player == player)?;
        let interceptor = board.ours().iter().find(|own| own.id == player)?;
        let scores = if does_our_turn_come {
            reaches_goal(board, interceptor)
        } else {
            0.0
        };
        Some(
            d6(intercept_need(interceptor, offer.modifier))
                * (w.ball_loss + scores * w.stop_score * w.touchdown),
        )
    };
    best(candidates, |command| {
        let Command::ChooseInterception(choice) = command else {
            return None;
        };
        Some(choice.player.and_then(attempt).unwrap_or(0.0))
    })
}

#[must_use]
pub fn foul_assist_choice(
    c: &Context,
    pending: &FoulAssistsQuestion,
    candidates: &[Candidate],
) -> Option<usize> {
    let fouler = c
        .board
        .ours()
        .iter()
        .find(|player| player.id == pending.player)?;
    let target = c
        .board
        .theirs()
        .iter()
        .find(|player| player.id == pending.target)?;
    best(candidates, |command| {
        let Command::ChooseFoulAssists(choice) = command else {
            return None;
        };
        let assists = FoulAssists {
            modifier: choice.count - pending.defensive,
            none: false,
        };
        Some(foul_value(
            c,
            (fouler, target),
            &foul_odds(&c.board, (fouler, target), assists),
        ))
    })
}
