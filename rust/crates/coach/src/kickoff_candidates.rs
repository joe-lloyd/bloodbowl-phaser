use alloc::{format, string::String, vec::Vec};

use domain::{
    commands::{Command, KickoffMovePlayer, KickoffPlacePlayer, KickoffSelectPlayer, Nothing},
    game::Match,
    ids::PlayerId,
    kickoff::kickoff_events::is_pickable_kickoff_player,
    rules::pitch_squares::is_standable_square,
    square::Square,
    state::{
        kick::{KickoffEvent, KickoffPlay, KickoffTurn},
        player::Player,
        questions::KickoffEventPending,
    },
};

use crate::candidate::{Candidate, CandidateKind, Label, Said, describe_player};

fn pickable<'a>(m: &'a Match, pending: &KickoffEventPending) -> impl Iterator<Item = &'a Player> {
    let opponents: Vec<&Player> = m.opponents_of(pending.chooser).collect();
    m.squad(pending.chooser).filter(move |player| {
        !pending.selected.contains(&player.id)
            && is_pickable_kickoff_player(pending.event, player, &opponents)
    })
}

fn place_label(player: &Player) -> String {
    format!("Place {} under the ball", describe_player(player))
}

fn place_command(player: PlayerId, at: Square) -> Command {
    Command::KickoffPlacePlayer(KickoffPlacePlayer {
        player,
        x: at.column(),
        y: at.row(),
    })
}

fn pick_candidate(pending: &KickoffEventPending, player: &Player) -> Candidate {
    let pick = Command::KickoffSelectPlayer(KickoffSelectPlayer { player: player.id });
    let Some(landing) = pending.landing else {
        return Candidate::decision(
            pick,
            format!("Pick {} for {}", describe_player(player), pending.event),
        );
    };
    let more = Vec::from([place_command(player.id, landing)]);
    Candidate {
        more,
        ..Candidate::decision(pick, place_label(player))
    }
}

fn place_candidates(m: &Match, pending: &KickoffEventPending) -> Vec<Candidate> {
    let Some(landing) = pending.landing else {
        return Vec::new();
    };
    let chosen = pending.selected.iter().filter_map(|player| m.find(*player));
    chosen
        .map(|player| Candidate::decision(place_command(player.id, landing), place_label(player)))
        .collect()
}

#[must_use]
pub fn kickoff_choice_candidates(m: &Match, pending: &KickoffEventPending) -> Vec<Candidate> {
    let is_full =
        i32::try_from(pending.selected.len()).is_ok_and(|chosen| chosen >= pending.selection_limit);
    let event = pending.event;
    let mut out = Vec::from([Candidate::decision(
        Command::KickoffSkip(Nothing {}),
        format!("Skip the {event} step"),
    )]);
    if event != KickoffEvent::HighKick {
        let confirm = Command::KickoffConfirm(Nothing {});
        out.push(Candidate::decision(
            confirm,
            format!("Confirm the {event} step"),
        ));
    }
    out.extend(place_candidates(m, pending));
    if !is_full {
        out.extend(pickable(m, pending).map(|player| pick_candidate(pending, player)));
    }
    out
}

fn one_square_steps(m: &Match, player: &Player) -> Vec<Candidate> {
    let Some(from) = player.at else {
        return Vec::new();
    };
    let is_open = |to: &Square| is_standable_square(&m.format, *to) && m.player_at(*to).is_none();
    let step = |to: Square| {
        let command = KickoffMovePlayer {
            player: player.id,
            x: to.column(),
            y: to.row(),
        };
        let label = Label::Player(player.id, Said::To("steps to", to));
        Candidate::of(
            CandidateKind::Step,
            Command::KickoffMovePlayer(command),
            label,
        )
    };
    from.around().filter(is_open).map(step).collect()
}

fn is_replacement(candidate: &Candidate) -> bool {
    matches!(&candidate.command, Command::DeclareAction(declared) if declared.block_replacement.is_some())
}

fn end_of(turn: &KickoffTurn) -> Candidate {
    let label = Label::Text(format!("End {}", turn.event));
    Candidate::of(CandidateKind::EndTurn, Command::EndTurn(Nothing {}), label)
}

#[must_use]
pub fn kickoff_turn_candidates(
    m: &Match,
    turn: &KickoffTurn,
    plays: impl FnOnce() -> Vec<Candidate>,
) -> Vec<Candidate> {
    match &turn.play {
        KickoffPlay::Actions(_) => plays()
            .into_iter()
            .filter(|candidate| !is_replacement(candidate))
            .map(|candidate| {
                if candidate.kind == CandidateKind::EndTurn {
                    end_of(turn)
                } else {
                    candidate
                }
            })
            .collect(),
        KickoffPlay::OneSquare(_) => {
            let waiting = turn
                .players
                .iter()
                .filter(|player| !m.turn.activated.contains(player));
            let steps = waiting
                .filter_map(|player| m.find(*player))
                .flat_map(|player| one_square_steps(m, player));
            steps.chain([end_of(turn)]).collect()
        }
    }
}
