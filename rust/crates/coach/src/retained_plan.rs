use alloc::rc::Rc;

use domain::{
    game::Match,
    ids::{PlayerId, TeamId},
    kickoff::kick_record::kickoff_turn_of,
    state::{kick::KickoffEvent, words::Action},
};

use crate::{
    activation::{Activation, Intent, PlanIdentity, plain_activation, plan_identity},
    board::{BallView, Board},
    cells::{Key, key},
};

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
struct TurnKey {
    team: Option<TeamId>,
    number: i32,
    is_half2: bool,
    is_extra_time: bool,
    event: Option<KickoffEvent>,
}

impl TurnKey {
    fn of(m: &Match) -> Self {
        Self {
            team: m.turn.team,
            number: m.turn.number,
            is_half2: m.turn.is_half2,
            is_extra_time: m.turn.extra_time,
            event: kickoff_turn_of(m).map(|turn| turn.event),
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
enum BallKey {
    Carried(PlayerId),
    Loose(Key),
    Nowhere,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
struct Possession {
    first: BallKey,
    second: Option<BallKey>,
}

fn ball_key(ball: &BallView) -> BallKey {
    match ball {
        BallView::Carried { carrier, .. } => BallKey::Carried(carrier.id),
        BallView::Loose { at, .. } => BallKey::Loose(key(*at)),
        BallView::None { .. } => BallKey::Nowhere,
    }
}

impl Possession {
    fn of(board: &Board) -> Self {
        Self {
            first: ball_key(&board.balls.first),
            second: board.balls.second.as_ref().map(ball_key),
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub struct PlanKey {
    identity: PlanIdentity,
    turn: TurnKey,
    possession: Possession,
    chance: Option<u64>,
    turn_left: Option<u64>,
}

#[derive(Clone)]
pub struct RetainedPlan {
    pub activation: Rc<Activation>,
    pub turn_left: Option<f64>,
    turn: TurnKey,
    possession: Possession,
}

const fn is_travel(intent: &Intent) -> bool {
    matches!(
        intent,
        Intent::Reposition { .. } | Intent::Score { .. } | Intent::Carrier { .. }
    )
}

impl RetainedPlan {
    #[must_use]
    pub fn of(board: &Board, activation: Rc<Activation>) -> Self {
        Self {
            activation,
            turn_left: None,
            turn: TurnKey::of(board.game),
            possession: Possession::of(board),
        }
    }

    #[must_use]
    pub fn with_turn_left(&self, turn_left: f64) -> Self {
        Self {
            turn_left: Some(turn_left),
            ..self.clone()
        }
    }

    #[must_use]
    pub fn is_current(&self, board: &Board, (actor, action): (PlayerId, Action)) -> bool {
        self.activation.player.id == actor
            && self.activation.action == action
            && self.turn == TurnKey::of(board.game)
            && (matches!(self.activation.intent, Intent::Fumblerooski { .. })
                || self.possession == Possession::of(board))
    }

    #[must_use]
    pub fn does_travel(&self) -> bool {
        is_travel(&self.activation.intent)
    }

    #[must_use]
    pub fn plain(&self) -> Self {
        Self {
            activation: Rc::new(plain_activation(&self.activation)),
            ..self.clone()
        }
    }

    #[must_use]
    pub fn key(&self) -> PlanKey {
        PlanKey {
            identity: plan_identity(&self.activation),
            turn: self.turn,
            possession: self.possession,
            chance: self
                .activation
                .intent
                .route()
                .map(|route| route.chance().to_bits()),
            turn_left: self.turn_left.map(f64::to_bits),
        }
    }
}
