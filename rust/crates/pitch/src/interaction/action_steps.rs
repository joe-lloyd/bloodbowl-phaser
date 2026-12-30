use alloc::vec::Vec;

use domain::{
    events::StepId,
    rules::block_replacements::block_replacement_label,
    state::words::{Action, BlockReplacement},
};

use super::state::PlanStep;

const fn step(id: StepId, label: &'static str) -> PlanStep {
    PlanStep { id, label }
}

const MOVE: PlanStep = step(StepId::Move, "Move");
const SELECT_TARGET: PlanStep = step(StepId::Target, "Select Target");
pub(super) const LEAVE_BALL_STEP: PlanStep = step(StepId::LeaveBall, "Leave Ball");
pub(super) const STAND_UP_STEP: PlanStep = step(StepId::StandUp, "Stand Up");

#[must_use]
pub(super) const fn is_special(action: Action) -> bool {
    matches!(
        action,
        Action::Stab
            | Action::BreatheFire
            | Action::Vomit
            | Action::Gaze
            | Action::Chomp
            | Action::Chainsaw
    )
}

const THROWS: [(Action, PlanStep); 4] = [
    (Action::Pass, step(StepId::Pass, "Pass")),
    (Action::Punt, step(StepId::Punt, "Punt (pick direction)")),
    (Action::ThrowBomb, step(StepId::Bomb, "Throw Bomb")),
    (
        Action::ThrowTeamMate,
        step(StepId::Throw, "Throw Team-mate"),
    ),
];

fn finish_step(action: Action) -> Option<PlanStep> {
    Some(match action {
        Action::Stab
        | Action::BreatheFire
        | Action::Vomit
        | Action::Chomp
        | Action::Chainsaw
        | Action::Gaze => SELECT_TARGET,
        Action::Pass | Action::Punt | Action::ThrowBomb | Action::ThrowTeamMate => {
            return THROWS
                .into_iter()
                .find_map(|(kind, step)| (action == kind).then_some(step));
        }
        Action::BallAndChain => step(StepId::Swing, "Swing (pick a direction)"),
        Action::Blitz | Action::Block => step(StepId::Block, "Block"),
        Action::Handoff => step(StepId::Handoff, "Handoff"),
        Action::Foul => step(StepId::Foul, "Foul"),
        Action::MultipleBlock => step(StepId::MultipleBlock, "Select Two Targets"),
        Action::SecureBall => step(StepId::Move, "Move to secure the ball"),
        Action::Move | Action::Special | Action::Forgoe => return None,
    })
}

const fn does_move_first(action: Action) -> bool {
    matches!(
        action,
        Action::Gaze
            | Action::Pass
            | Action::Punt
            | Action::Blitz
            | Action::Handoff
            | Action::Foul
            | Action::ThrowTeamMate
    )
}

pub(super) fn kick_team_mate_steps() -> Vec<PlanStep> {
    Vec::from([MOVE, step(StepId::Throw, "Kick Team-mate")])
}

pub(super) fn action_steps_for(
    action: Action,
    replacement: Option<BlockReplacement>,
) -> Vec<PlanStep> {
    let Some(finish) = finish_step(action) else {
        return Vec::from([MOVE]);
    };
    if let Some(replacement) = replacement.filter(|_| action == Action::Blitz) {
        let label = block_replacement_label(replacement);
        return Vec::from([MOVE, step(StepId::Target, label)]);
    }
    if does_move_first(action) {
        Vec::from([MOVE, finish])
    } else {
        Vec::from([finish])
    }
}
