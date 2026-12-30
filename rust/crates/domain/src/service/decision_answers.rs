use alloc::vec::Vec;

use crate::{
    ids::PlayerId,
    inducements::match_inducements::valid_choice_answer,
    square::Square,
    state::questions::{
        Answer, AssistSide, BitePurpose, BiteQuestion, CrossAssistQuestion, FoulAssistsQuestion,
        InducementAnswer, InducementQuestion, ReserveMoveQuestion,
    },
    variants::Format,
};

#[must_use]
pub fn can_choose_bite_target(question: &BiteQuestion, target: Option<PlayerId>) -> bool {
    target.map_or(
        question.purpose != Some(BitePurpose::SquigBlock),
        |target| question.targets.contains(&target),
    )
}

#[must_use]
pub fn answer_inducement_choice(
    format: &Format,
    question: &InducementQuestion,
    answer: InducementAnswer,
) -> Option<Answer> {
    valid_choice_answer(format, question, answer).map(Answer::Inducement)
}

#[must_use]
pub fn answer_foul_assists(question: &FoulAssistsQuestion, count: i32) -> Option<Answer> {
    (0..=question.available)
        .contains(&count)
        .then_some(Answer::FoulAssists(count))
}

#[must_use]
pub fn answer_reserve_move(
    question: &ReserveMoveQuestion,
    chosen: Option<(PlayerId, Square)>,
) -> Option<Answer> {
    let is_offered = chosen.is_none_or(|(player, square)| {
        question.players.contains(&player) && question.squares.contains(&square)
    });
    is_offered.then_some(Answer::ReserveMove(chosen))
}

#[must_use]
pub fn answer_cross_assists(
    question: &CrossAssistQuestion,
    pledges: Vec<(PlayerId, AssistSide)>,
) -> Option<Answer> {
    let is_offered = |&(player, side): &(PlayerId, AssistSide)| {
        question
            .offers
            .iter()
            .any(|offer| offer.player == player && offer.sides.contains(&side))
    };
    let is_once = |&(player, _): &(PlayerId, AssistSide)| {
        pledges
            .iter()
            .filter(|(pledged, _)| *pledged == player)
            .count()
            == 1
    };
    let is_valid = pledges
        .iter()
        .all(|pledge| is_offered(pledge) && is_once(pledge));
    is_valid.then_some(Answer::CrossAssist(pledges))
}
