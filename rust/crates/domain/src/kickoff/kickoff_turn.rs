use alloc::vec::Vec;

use crate::{
    game::Match,
    ids::{PlayerId, TeamId},
    kickoff::kick_record::kickoff_turn_of,
    state::{
        kick::{ActionPlay, KickoffEvent, KickoffPlay, KickoffTurn, OneSquarePlay, Resume},
        player::Player,
        turn::Turn,
        words::{Action, Phase},
    },
    variants::TableId,
};

const MINI_TURN_ACTIONS: [Action; 3] = [Action::Move, Action::Blitz, Action::ThrowTeamMate];

const ONE_SQUARE_EVENTS: [KickoffEvent; 3] = [
    KickoffEvent::AlertDefence,
    KickoffEvent::QuickSnap,
    KickoffEvent::GetReadyLads,
];

fn is_one_square_event(event: KickoffEvent) -> bool {
    ONE_SQUARE_EVENTS.contains(&event)
}

#[must_use]
pub fn kickoff_turn_play(event: KickoffEvent) -> Option<KickoffPlay> {
    let acts = |actions: &[Action]| {
        Some(KickoffPlay::Actions(ActionPlay {
            actions: actions.to_vec(),
        }))
    };
    if is_one_square_event(event) {
        return Some(KickoffPlay::OneSquare(OneSquarePlay {}));
    }
    if matches!(event, KickoffEvent::Charge | KickoffEvent::Blitz) {
        return acts(&MINI_TURN_ACTIONS);
    }
    if event == KickoffEvent::QuickAttack {
        acts(&[Action::Block])
    } else {
        None
    }
}

fn may_kick_team_mate(m: &Match, event: KickoffEvent) -> bool {
    event == KickoffEvent::Charge && m.format.kickoff_table() == TableId::Sevens
}

#[must_use]
pub fn unspent_turn(turn: &Turn) -> Turn {
    Turn {
        team: turn.team,
        number: turn.number,
        is_half2: turn.is_half2,
        extra_time: turn.extra_time,
        ..Turn::default()
    }
}

#[derive(Clone, Debug, PartialEq)]
pub struct KickoffTurnStart {
    pub event: KickoffEvent,
    pub team: TeamId,
    pub players: Vec<PlayerId>,
    pub selection_limit: i32,
}

#[derive(Clone, Debug, PartialEq)]
pub struct OpenedKickoffTurn {
    pub turn: Turn,
    pub step: KickoffTurn,
}

#[must_use]
pub fn opened_kickoff_turn(
    m: &Match,
    start: &KickoffTurnStart,
    players: &[&Player],
) -> Option<OpenedKickoffTurn> {
    let play = kickoff_turn_play(start.event)?;
    let idle = players
        .iter()
        .map(|player| player.id)
        .filter(|player| !start.players.contains(player));
    let turn = Turn {
        team: Some(start.team),
        activated: idle.collect(),
        has_kicked_team_mate: !may_kick_team_mate(m, start.event),
        ..unspent_turn(&m.turn)
    };
    let step = KickoffTurn {
        event: start.event,
        players: start.players.clone(),
        selection_limit: start.selection_limit,
        play,
        resume: Resume {
            active_team: m.active_team,
            team: m.turn.team,
            turn_number: m.turn.number,
        },
    };
    Some(OpenedKickoffTurn { turn, step })
}

#[must_use]
pub fn closed_kickoff_turn(turn: &Turn, kickoff: &KickoffTurn) -> Turn {
    Turn {
        team: kickoff.resume.team,
        number: kickoff.resume.turn_number,
        ..unspent_turn(turn)
    }
}

#[must_use]
pub fn is_turn_running(m: &Match) -> bool {
    m.phase == Phase::Play || (m.phase == Phase::Kickoff && kickoff_turn_of(m).is_some())
}

#[must_use]
pub fn kickoff_turn_allows(m: &Match, action: Action) -> bool {
    kickoff_turn_of(m).is_none_or(|turn| match &turn.play {
        KickoffPlay::Actions(play) => play.actions.contains(&action),
        KickoffPlay::OneSquare(_) => false,
    })
}

fn has_settled_action(m: &Match) -> bool {
    m.active.as_ref().is_some_and(|active| {
        active.committed == Some(true) || active.squig_rage_settled == Some(true)
    })
}

#[must_use]
pub fn may_reselect(m: &Match) -> bool {
    kickoff_turn_of(m).is_some_and(|running| {
        !has_settled_action(m)
            && m.turn.movement_used.is_empty()
            && !running
                .players
                .iter()
                .any(|player| m.turn.activated.contains(player))
    })
}
