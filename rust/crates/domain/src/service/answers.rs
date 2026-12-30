use alloc::{format, string::String, sync::Arc, vec::Vec};

use crate::{
    commands::{ChooseInducement, ChooseInterception, Command, LendAssists, UseReroll},
    ids::PlayerId,
    service::decision_answers::{
        answer_cross_assists, answer_foul_assists, answer_inducement_choice, answer_reserve_move,
        can_choose_bite_target,
    },
    square::Square,
    state::{
        questions::{
            Answer, AssistSide, CrossAssistQuestion, InducementAnswer, InducementQuestion,
            InterceptionQuestion, Pending, RerollQuestion, ReserveMoveQuestion,
        },
        words::Stat,
    },
    variants::Format,
};

type Outcome = Result<Answer, String>;

fn offered(answer: Option<Answer>, refusal: &str) -> Outcome {
    answer.ok_or_else(|| refusal.into())
}

fn reroll(question: &RerollQuestion, command: &UseReroll) -> Outcome {
    let is_offered = command
        .source
        .is_none_or(|source| question.sources.contains(&source));
    let answer = Answer::Reroll {
        accept: command.accept,
        source: command.source,
    };
    offered(is_offered.then_some(answer), "invalid-reroll-source")
}

fn inducement(
    format: &Format,
    question: &InducementQuestion,
    command: &ChooseInducement,
) -> Outcome {
    let is_known_stat = command
        .stat
        .is_none_or(|stat| matches!(stat, Stat::St | Stat::Ag));
    let answer = InducementAnswer {
        player: command.player,
        skill: command.skill.as_deref().map(Arc::from),
        stat: command.stat,
        spell: command.spell,
        square: command.x.zip(command.y).map(|(x, y)| Square::of(x, y)),
    };
    let chosen = if is_known_stat {
        answer_inducement_choice(format, question, answer)
    } else {
        None
    };
    offered(chosen, "invalid-inducement-choice")
}

fn interceptor(question: &InterceptionQuestion, command: &ChooseInterception) -> Outcome {
    let is_candidate = |player| {
        question
            .candidates
            .iter()
            .any(|candidate| candidate.player == player)
    };
    let answer = command
        .player
        .is_none_or(is_candidate)
        .then_some(Answer::Interceptor(command.player));
    offered(answer, "invalid-interception-player")
}

fn assists(question: &CrossAssistQuestion, command: &LendAssists) -> Outcome {
    let to_attacker = command
        .to_attacker
        .iter()
        .map(|&player| (player, AssistSide::Attacker));
    let to_defender = command
        .to_defender
        .iter()
        .map(|&player| (player, AssistSide::Defender));
    let pledges: Vec<_> = to_attacker.chain(to_defender).collect();
    offered(
        answer_cross_assists(question, pledges),
        "invalid-cross-assist",
    )
}

fn reserve_move(question: &ReserveMoveQuestion, chosen: Option<(PlayerId, Square)>) -> Outcome {
    offered(
        answer_reserve_move(question, chosen),
        "invalid-reserve-move",
    )
}

fn answer_for_play(pending: &Pending, command: &Command) -> Option<Outcome> {
    Some(match (pending, command) {
        (Pending::Reroll(question), Command::UseReroll(command)) => reroll(question, command),
        (Pending::Reaction(_), Command::UseReaction(command)) => Ok(Answer::Accept(command.accept)),
        (Pending::Apothecary(_), Command::UseApothecary(command)) => {
            Ok(Answer::Accept(command.accept))
        }
        (Pending::Bite(question), Command::ChooseBiteTarget(command)) => {
            let is_target = can_choose_bite_target(question, command.player);
            offered(
                is_target.then_some(Answer::Bite(command.player)),
                "invalid-bite-target",
            )
        }
        (Pending::Interception(question), Command::ChooseInterception(command)) => {
            interceptor(question, command)
        }
        (Pending::FoulAssists(question), Command::ChooseFoulAssists(command)) => offered(
            answer_foul_assists(question, command.count),
            "invalid-foul-assists",
        ),
        _ => return None,
    })
}

fn answer_between_plays(pending: &Pending, command: &Command) -> Option<Outcome> {
    Some(match (pending, command) {
        (Pending::ReserveMove(question), Command::MoveReserve(command)) => reserve_move(
            question,
            Some((command.player, Square::of(command.x, command.y))),
        ),
        (Pending::ReserveMove(question), Command::KeepReserves(_)) => reserve_move(question, None),
        (Pending::CrossAssist(question), Command::LendAssists(command)) => {
            assists(question, command)
        }
        _ => return None,
    })
}

pub fn answer_from(format: &Format, pending: &Pending, command: &Command) -> Outcome {
    if let (Pending::Inducement(question), Command::ChooseInducement(command)) = (pending, command)
    {
        return inducement(format, question, command);
    }
    let answer =
        answer_for_play(pending, command).or_else(|| answer_between_plays(pending, command));
    answer.unwrap_or_else(|| {
        Err(format!(
            "no-pending-{}",
            command.replies_to().unwrap_or_default()
        ))
    })
}
