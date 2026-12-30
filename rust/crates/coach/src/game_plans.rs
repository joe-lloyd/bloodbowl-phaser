use alloc::vec::Vec;

use crate::{
    activation::{Activation, Intent, Role},
    rng::CoachRng,
    weights::Override,
};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Lean {
    Pass,
    ThrowTeammate,
    Handoff,
    Carrier,
    Block,
    Blitz,
    MultipleBlock,
    Foul,
    Reposition(Role),
}

#[derive(Debug)]
pub struct GamePlan {
    pub name: &'static str,
    pub weights: &'static [Override],
    leans: &'static [(Lean, f64)],
}

pub static GAME_PLANS: [GamePlan; 5] = [
    GamePlan { name: "balanced", weights: &[], leans: &[] },
    GamePlan {
        name: "aerial",
        weights: &[],
        leans: &[
            (Lean::Pass, 6.0),
            (Lean::ThrowTeammate, 6.0),
            (Lean::Handoff, 3.0),
            (Lean::Reposition(Role::Receiver), 3.0),
            (Lean::Reposition(Role::Deep), 4.0),
            (Lean::Reposition(Role::Throw), 4.0),
        ],
    },
    GamePlan {
        name: "flank",
        weights: &[("flank", 3.0)],
        leans: &[
            (Lean::Reposition(Role::Flank), 5.0),
            (Lean::Reposition(Role::Receiver), 2.0),
            (Lean::Handoff, 4.0),
            (Lean::Pass, 3.0),
        ],
    },
    GamePlan {
        name: "grind",
        weights: &[],
        leans: &[(Lean::Reposition(Role::Cage), 4.0), (Lean::Carrier, 2.0), (Lean::Reposition(Role::Screen), 2.0)],
    },
    GamePlan {
        name: "bash",
        weights: &[],
        leans: &[
            (Lean::Block, 4.0),
            (Lean::Blitz, 4.0),
            (Lean::MultipleBlock, 4.0),
            (Lean::Foul, 4.0),
            (Lean::Reposition(Role::Mark), 2.0),
        ],
    },
];

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Variety {
    pub margin: f64,
}

pub const STANDARD_VARIETY: Variety = Variety { margin: 8.0 };

const fn lean_of(intent: &Intent) -> Option<Lean> {
    match intent {
        Intent::Pass { .. } => Some(Lean::Pass),
        Intent::ThrowTeammate(_) => Some(Lean::ThrowTeammate),
        Intent::Handoff { .. } => Some(Lean::Handoff),
        Intent::Carrier { .. } => Some(Lean::Carrier),
        Intent::Block { .. } => Some(Lean::Block),
        Intent::Blitz { .. } => Some(Lean::Blitz),
        Intent::MultipleBlock { .. } => Some(Lean::MultipleBlock),
        Intent::Foul { .. } => Some(Lean::Foul),
        Intent::Reposition { role, .. } => Some(Lean::Reposition(*role)),
        Intent::Score { .. }
        | Intent::Pickup { .. }
        | Intent::SecureBall { .. }
        | Intent::Gaze { .. }
        | Intent::Replacement { .. }
        | Intent::Punt { .. }
        | Intent::BallAndChain { .. }
        | Intent::Fumblerooski { .. }
        | Intent::Bomb { .. }
        | Intent::StandUp => None,
    }
}

impl GamePlan {
    fn lean(&self, plan: &Activation) -> f64 {
        let wanted = lean_of(&plan.intent);
        self.leans.iter().find(|(lean, _)| Some(*lean) == wanted).map_or(0.0, |(_, worth)| *worth)
    }
}

pub struct Choosing<'r> {
    pub plan: &'r GamePlan,
    pub variety: Variety,
    pub rng: &'r mut CoachRng,
}

struct Scored<'o, T> {
    option: &'o T,
    score: f64,
}

#[must_use]
pub fn choose_plan<'o, T>(
    options: &'o [T],
    activation: impl Fn(&T) -> &Activation,
    choosing: Choosing,
) -> Option<&'o T> {
    let Choosing { plan, variety, rng } = choosing;
    let best = options.iter().map(|option| activation(option).value).fold(f64::NEG_INFINITY, f64::max);
    let is_best_score = |option: &&T| {
        let plan = activation(option);
        plan.value >= best && matches!(plan.intent, Intent::Score { .. })
    };
    if let Some(scoring) = options.iter().find(is_best_score) {
        return Some(scoring);
    }
    let leaned = |option| Scored { option, score: activation(option).value + plan.lean(activation(option)) };
    let scored: Vec<Scored<T>> = options.iter().map(leaned).collect();
    let top = scored.iter().reduce(|top, next| if next.score > top.score { next } else { top })?;
    if variety.margin <= 0.0 {
        return Some(top.option);
    }
    let floor = top.score - variety.margin;
    let close = || scored.iter().filter(|scored| scored.score > floor);
    let total = close().fold(0.0, |sum, scored| sum + (scored.score - floor));
    let mut roll = rng.draw() * total;
    let picked = close().find(|scored| {
        roll -= scored.score - floor;
        roll < 0.0
    });
    picked.or_else(|| close().last()).map(|scored| scored.option)
}
