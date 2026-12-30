use alloc::vec::Vec;
use core::mem::{Discriminant, discriminant};

use domain::{
    commands::SwoopFacing,
    ids::PlayerId,
    square::Square,
    state::words::{Action, BlockReplacement, TeamMateMode},
};

use crate::{board::FieldPlayer, chance::RollTarget, routes::Route};

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub enum Tier {
    Prepare,
    Score,
    Handoff,
    Carrier,
    SureBlock,
    Pickup,
    Assist,
    Blitz,
    Support,
    Risky,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum Role {
    Cage,
    Receiver,
    Mark,
    Screen,
    Chase,
    Stall,
    Safety,
    Feed,
    Throw,
    Park,
    Flank,
    Deep,
    Steady,
}

#[derive(Clone)]
pub enum Intent {
    Score {
        route: Route,
    },
    Carrier {
        route: Route,
    },
    Pickup {
        route: Route,
    },
    SecureBall {
        route: Route,
    },
    Gaze {
        target: FieldPlayer,
        route: Option<Route>,
    },
    MultipleBlock {
        targets: [FieldPlayer; 2],
    },
    Handoff {
        to: FieldPlayer,
        route: Option<Route>,
        launcher: Option<FieldPlayer>,
    },
    Pass {
        to: FieldPlayer,
        route: Option<Route>,
        set_piece: bool,
        hail_mary: bool,
    },
    ThrowTeammate(Throw),
    Block {
        target: FieldPlayer,
    },
    Foul {
        target: FieldPlayer,
        route: Option<Route>,
    },
    Blitz {
        target: FieldPlayer,
        route: Option<Route>,
    },
    Replacement {
        replacement: BlockReplacement,
        target: FieldPlayer,
        route: Option<Route>,
    },
    Reposition {
        role: Role,
        route: Route,
        partner: Option<FieldPlayer>,
    },
    Punt {
        aim: Square,
        route: Option<Route>,
    },
    BallAndChain {
        aim: Square,
    },
    Fumblerooski {
        aim: Square,
        receiver: FieldPlayer,
    },
    Bomb {
        aim: Square,
    },
    StandUp,
}

#[derive(Clone)]
pub struct Throw {
    pub mate: FieldPlayer,
    pub aim: Square,
    pub carrying: bool,
    pub mode: TeamMateMode,
    pub swoop: Option<SwoopFacing>,
    pub route: Option<Route>,
}

#[derive(Clone)]
pub struct Activation {
    pub player: FieldPlayer,
    pub action: Action,
    pub intent: Intent,
    pub tier: Tier,
    pub value: f64,
    pub own: Option<f64>,
    pub rolls: Vec<RollTarget>,
}

impl Intent {
    #[must_use]
    pub const fn route(&self) -> Option<&Route> {
        match self {
            Self::Score { route }
            | Self::Carrier { route }
            | Self::Pickup { route }
            | Self::SecureBall { route }
            | Self::Reposition { route, .. } => Some(route),
            Self::Gaze { route, .. }
            | Self::Handoff { route, .. }
            | Self::Pass { route, .. }
            | Self::ThrowTeammate(Throw { route, .. })
            | Self::Foul { route, .. }
            | Self::Blitz { route, .. }
            | Self::Replacement { route, .. }
            | Self::Punt { route, .. } => route.as_ref(),
            Self::MultipleBlock { .. }
            | Self::Block { .. }
            | Self::BallAndChain { .. }
            | Self::Fumblerooski { .. }
            | Self::Bomb { .. }
            | Self::StandUp => None,
        }
    }

    pub const fn route_mut(&mut self) -> Option<&mut Route> {
        match self {
            Self::Score { route }
            | Self::Carrier { route }
            | Self::Pickup { route }
            | Self::SecureBall { route }
            | Self::Reposition { route, .. } => Some(route),
            Self::Gaze { route, .. }
            | Self::Handoff { route, .. }
            | Self::Pass { route, .. }
            | Self::ThrowTeammate(Throw { route, .. })
            | Self::Foul { route, .. }
            | Self::Blitz { route, .. }
            | Self::Replacement { route, .. }
            | Self::Punt { route, .. } => route.as_mut(),
            Self::MultipleBlock { .. }
            | Self::Block { .. }
            | Self::BallAndChain { .. }
            | Self::Fumblerooski { .. }
            | Self::Bomb { .. }
            | Self::StandUp => None,
        }
    }

    #[must_use]
    pub const fn target(&self) -> Option<&FieldPlayer> {
        match self {
            Self::Gaze { target, .. }
            | Self::Block { target }
            | Self::Foul { target, .. }
            | Self::Blitz { target, .. }
            | Self::Replacement { target, .. } => Some(target),
            Self::Score { .. }
            | Self::Carrier { .. }
            | Self::Pickup { .. }
            | Self::SecureBall { .. }
            | Self::MultipleBlock { .. }
            | Self::Handoff { .. }
            | Self::Pass { .. }
            | Self::ThrowTeammate(_)
            | Self::Reposition { .. }
            | Self::Punt { .. }
            | Self::BallAndChain { .. }
            | Self::Fumblerooski { .. }
            | Self::Bomb { .. }
            | Self::StandUp => None,
        }
    }
}

#[must_use]
pub fn plain_activation(plan: &Activation) -> Activation {
    let mut kept = plan.clone();
    if let Some(route) = kept.intent.route_mut() {
        *route = route.plain();
    }
    kept
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
enum Aim {
    Nothing,
    Player(PlayerId),
    Pair(PlayerId, PlayerId),
    Square(Square),
    Launch(TeamMateMode, PlayerId, Square, Option<SwoopFacing>),
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub struct PlanIdentity {
    player: PlayerId,
    action: Action,
    kind: Discriminant<Intent>,
    aim: Aim,
}

fn aim_of(intent: &Intent) -> Aim {
    if let Some(target) = intent.target() {
        return Aim::Player(target.id);
    }
    match intent {
        Intent::Handoff { to, .. } | Intent::Pass { to, .. } => Aim::Player(to.id),
        Intent::ThrowTeammate(Throw {
            mate,
            aim,
            mode,
            swoop,
            ..
        }) => Aim::Launch(*mode, mate.id, *aim, *swoop),
        Intent::Punt { aim, .. }
        | Intent::BallAndChain { aim }
        | Intent::Fumblerooski { aim, .. }
        | Intent::Bomb { aim } => Aim::Square(*aim),
        Intent::MultipleBlock {
            targets: [one, other],
        } => Aim::Pair(one.id.min(other.id), one.id.max(other.id)),
        Intent::Score { route }
        | Intent::Carrier { route }
        | Intent::Pickup { route }
        | Intent::SecureBall { route }
        | Intent::Reposition { route, .. } => Aim::Square(route.to),
        Intent::Gaze { .. }
        | Intent::Block { .. }
        | Intent::Foul { .. }
        | Intent::Blitz { .. }
        | Intent::Replacement { .. }
        | Intent::StandUp => Aim::Nothing,
    }
}

#[must_use]
pub fn plan_identity(plan: &Activation) -> PlanIdentity {
    PlanIdentity {
        player: plan.player.id,
        action: plan.action,
        kind: discriminant(&plan.intent),
        aim: aim_of(&plan.intent),
    }
}
