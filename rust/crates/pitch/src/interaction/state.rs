use domain::{
    events::{FinishPick, MovementHalf, StepId},
    ids::{PlayerId, TeamId},
    square::Square,
    state::words::{Action, BlockReplacement, TeamMateMode},
};

pub(super) const SELECTED: u32 = 0x00ff_ff00;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(super) enum FinishKind {
    Pass,
    Handoff,
    Bomb,
    Block,
    Foul,
    ThrowTeamMate,
}

pub(super) type FinishKey = (Option<PlayerId>, Option<Action>);

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(super) struct PlanFinish {
    pub(super) kind: FinishKind,
    pub(super) key: FinishKey,
    pub(super) at: Square,
    pub(super) target: Option<PlayerId>,
    pub(super) pick: FinishPick,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(super) struct PlannedDeclaration {
    pub(super) action: Action,
    pub(super) against: Option<TeamId>,
    pub(super) team_mate_mode: Option<TeamMateMode>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(super) struct PlanStep {
    pub(super) id: StepId,
    pub(super) label: &'static str,
}

pub(super) type StepShown = (StepId, Option<MovementHalf>);

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(super) struct Click {
    pub(super) square: Square,
    pub(super) player: Option<PlayerId>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(super) struct Entry {
    pub(super) player: PlayerId,
    pub(super) action: Action,
    pub(super) replacement: Option<BlockReplacement>,
}

pub(super) const PLANNED_MOVE: PlannedDeclaration = PlannedDeclaration {
    action: Action::Move,
    against: None,
    team_mate_mode: None,
};

impl FinishKind {
    pub(super) const fn needs_contact(self) -> bool {
        match self {
            Self::Handoff | Self::Block | Self::Foul => true,
            Self::Pass | Self::Bomb | Self::ThrowTeamMate => false,
        }
    }

    pub(super) const fn is_throw(self) -> bool {
        match self {
            Self::Pass | Self::Handoff | Self::Bomb | Self::ThrowTeamMate => true,
            Self::Block | Self::Foul => false,
        }
    }

    pub(super) const fn step(self) -> Option<StepId> {
        match self {
            Self::Pass => Some(StepId::Pass),
            Self::Handoff => Some(StepId::Handoff),
            Self::Bomb => Some(StepId::Bomb),
            Self::Block => Some(StepId::Block),
            Self::Foul => Some(StepId::Foul),
            Self::ThrowTeamMate => None,
        }
    }
}
