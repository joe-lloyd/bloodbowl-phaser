use alloc::vec::Vec;

use domain::{
    commands::{Command, DeclareAction, EndActivation, KickBall, Nothing},
    game::Match,
    ids::{PlayerId, TeamId},
    inducements::match_inducements::holds_measure,
    kickoff::kick_record::kickoff_turn_of,
    legal::{LegalActions, PlayerActions, legal_actions},
    rules::{awaiting_declaration::awaiting_declaration, pitch_squares::is_standable_square},
    square::Square,
    state::{
        inducements::Measure,
        player::Player,
        questions::{ChoiceStage, Pending},
        words::{Action, Phase, Status, SubPhase},
    },
    variants::Format,
};

pub use crate::candidate::{Candidate, CandidateKind, Label};
use crate::{
    candidate::Said, decision_candidates::decision_candidates, kickoff_candidates::kickoff_turn_candidates,
    setup_candidates::setup_candidates, step_candidates::step_candidates,
};

#[derive(Clone, Debug, PartialEq)]
pub struct DecisionPoint {
    pub team: TeamId,
    pub phase: Phase,
    pub candidates: Vec<Candidate>,
}

const fn is_supported(action: Action) -> bool {
    !matches!(action, Action::Special | Action::Forgoe)
}

fn owner_of(m: &Match, pending: &Pending) -> Option<TeamId> {
    let team_of = |player: PlayerId| m.find(player).map(|player| player.team);
    match pending {
        Pending::BlockDice(asked) if asked.stage == Some(ChoiceStage::AttackerReroll) => team_of(asked.attacker),
        Pending::BlockDice(asked) => Some(asked.chooser),
        Pending::PushDirection(asked) => asked.chooser.or_else(|| team_of(asked.attacker)),
        Pending::FollowUp(asked) => team_of(asked.attacker),
        Pending::Touchback(asked) => Some(asked.team),
        Pending::Reroll(asked) => Some(asked.chooser),
        Pending::Reaction(asked) => Some(asked.chooser),
        Pending::Bite(asked) => Some(asked.chooser),
        Pending::Interception(asked) => Some(asked.chooser),
        Pending::Apothecary(asked) => Some(asked.chooser),
        Pending::Inducement(asked) => Some(asked.chooser),
        Pending::FoulAssists(asked) => Some(asked.chooser),
        Pending::ReserveMove(asked) => Some(asked.chooser),
        Pending::CrossAssist(asked) => Some(asked.chooser),
        Pending::KickoffEvent(asked) => Some(asked.chooser),
    }
}

fn setup_phase(m: &Match, team: TeamId) -> Vec<Candidate> {
    if matches!(m.sub_phase, Some(SubPhase::SetupKicking | SubPhase::SetupReceiving)) {
        return setup_candidates(m, team);
    }
    let flip = Command::CoinFlip(Nothing {});
    Vec::from([Candidate::of(CandidateKind::Setup, flip, Label::Plain("Flip the coin"))])
}

#[must_use]
pub fn enumerate_decision(m: &Match, kicking_team: Option<TeamId>) -> DecisionPoint {
    let active_team = m.active_team.unwrap_or(TeamId::FIRST);
    let at = |team, candidates| DecisionPoint { team, phase: m.phase, candidates };
    if let Some(pending) = &m.pending {
        return at(owner_of(m, pending).unwrap_or(active_team), decision_candidates(m, pending));
    }
    match m.phase {
        Phase::Setup => at(active_team, setup_phase(m, active_team)),
        Phase::Kickoff => {
            let turn = kickoff_turn_of(m);
            let kicker = kicking_team.filter(|_| turn.is_none()).or(m.active_team);
            let candidates = match (turn, kicker) {
                (Some(turn), _) => kickoff_turn_candidates(m, turn, || play_candidates(m)),
                (None, Some(kicker)) => kickoff_candidates(m, kicker),
                (None, None) => Vec::new(),
            };
            at(kicker.unwrap_or(active_team), candidates)
        }
        Phase::Play => at(active_team, play_candidates(m)),
        Phase::SandboxIdle | Phase::Touchdown | Phase::Halftime | Phase::GameOver => at(active_team, Vec::new()),
    }
}

fn kick_rows(format: &Format) -> [i8; 3] {
    let rows = format.layout.rows;
    let middle = rows / 2;
    let spread = (6 * i32::from(rows) + 11) / 22;
    let spread = i8::try_from(spread).unwrap_or(0);
    [middle - spread, middle, middle + spread]
}

fn kickoff_candidates(m: &Match, kicking_team: TeamId) -> Vec<Candidate> {
    let is_able = |player: &&Player| player.at.is_some() && player.is(Status::Active);
    let Some(kicker) = m.squad(kicking_team).find(is_able) else {
        return Vec::new();
    };
    let kicks_right = kicking_team == TeamId::FIRST;
    let last = m.format.layout.cols - 1;
    let column = |depth: i8| if kicks_right { last - depth } else { depth };
    let kick = |at: Square| {
        let command = KickBall { player: kicker.id, x: at.column(), y: at.row() };
        Candidate::of(CandidateKind::Kickoff, Command::KickBall(command), Label::Kick(at))
    };
    [2, 4, 6]
        .into_iter()
        .flat_map(|depth| kick_rows(&m.format).map(|row| Square::new(column(depth), row)))
        .filter(|&at| is_standable_square(&m.format, at))
        .map(kick)
        .collect()
}

fn targets_for(entry: &PlayerActions, action: Action) -> Vec<Option<TeamId>> {
    let targets = entry.against.as_ref().and_then(|against| {
        let is_blitz = action == Action::Blitz;
        is_blitz.then_some(&against.blitz).or_else(|| (action == Action::Foul).then_some(&against.foul))
    });
    targets.map_or_else(|| Vec::from([None]), |targets| targets.iter().copied().map(Some).collect())
}

const fn declaration(player: PlayerId, action: Action) -> DeclareAction {
    DeclareAction {
        player,
        action,
        block_replacement: None,
        razzle_dazzle: None,
        against: None,
        team_mate_mode: None,
    }
}

fn declare(command: DeclareAction, said: Said) -> Candidate {
    let label = Label::Player(command.player, said);
    Candidate::of(CandidateKind::Declare, Command::DeclareAction(command), label)
}

fn with_razzle_dazzle(candidate: &Candidate) -> Option<Candidate> {
    let (Command::DeclareAction(declared), Label::Player(player, said)) = (&candidate.command, &candidate.label) else {
        return None;
    };
    let command = Command::DeclareAction(DeclareAction { razzle_dazzle: Some(true), ..declared.clone() });
    Some(Candidate::of(CandidateKind::Declare, command, Label::Razzle(*player, *said)))
}

fn is_razzle_open(m: &Match) -> bool {
    let does_hold = |team| holds_measure(m, team, Measure::RazzleDazzle);
    m.active.is_none() && kickoff_turn_of(m).is_none() && m.active_team.is_some_and(does_hold)
}

fn declare_candidates(entry: &PlayerActions, out: &mut Vec<Candidate>) {
    for &action in entry.actions.iter().filter(|action| is_supported(**action)) {
        for against in targets_for(entry, action) {
            let command = DeclareAction { against, ..declaration(entry.player, action) };
            out.push(declare(command, Said::Declares(action, against)));
        }
    }
    for replacement in entry.replacements.iter().filter(|replacement| replacement.blitz) {
        let replacement = replacement.replacement;
        for against in targets_for(entry, Action::Blitz) {
            let block_replacement = Some(replacement);
            let command = DeclareAction { against, block_replacement, ..declaration(entry.player, Action::Blitz) };
            out.push(declare(command, Said::DeclaresBlitz(replacement)));
        }
    }
}

fn play_candidates(m: &Match) -> Vec<Candidate> {
    let acting = m.active.as_ref();
    let redeclaring = acting.map(|active| active.player).filter(|player| awaiting_declaration(m, *player));
    if let Some(active) = acting.filter(|_| redeclaring.is_none())
        && let Some(actor) = m.find(active.player).filter(|actor| Some(actor.team) == m.active_team)
    {
        return step_candidates(m, actor, active);
    }
    let LegalActions { players, can_end_turn, .. } = legal_actions(m);
    let has_razzle = is_razzle_open(m);
    let mut out = Vec::new();
    for entry in players.iter().filter(|entry| redeclaring.is_none_or(|player| player == entry.player)) {
        let first = out.len();
        declare_candidates(entry, &mut out);
        if has_razzle {
            let dazzling: Vec<Candidate> =
                out.get(first..).unwrap_or_default().iter().filter_map(with_razzle_dazzle).collect();
            out.extend(dazzling);
        }
    }
    if let Some(player) = redeclaring {
        let end = Command::EndActivation(EndActivation { player });
        out.push(Candidate::of(CandidateKind::EndActivation, end, Label::Plain("End the activation")));
    } else if can_end_turn {
        let end = Command::EndTurn(Nothing {});
        out.push(Candidate::of(CandidateKind::EndTurn, end, Label::Plain("End the turn")));
    }
    out
}
