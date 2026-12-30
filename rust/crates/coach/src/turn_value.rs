use alloc::vec::Vec;
use core::{cell::RefCell, cmp::Ordering, ops::BitOr};

use domain::{ids::PlayerId, square::Square, state::words::Action};

use crate::{
    activation::{Activation, Intent, Role, Throw},
    activation_context::Context,
    board::{Board, FieldPlayer, distance, first_ball, standing},
    routes::fall_risk,
};

const NEAR_BALL: i32 = 2;

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
struct Marks(u128);

const BLITZ: Marks = Marks(1 << 127);
const FOUL: Marks = Marks(1 << 126);
const PASS: Marks = Marks(1 << 125);
const HANDOFF: Marks = Marks(1 << 124);
const LOOSE_BALL: Marks = Marks(1 << 123);
const NOBODY: Marks = Marks(0);

impl Marks {
    fn of(player: PlayerId) -> Self {
        Self(
            u32::try_from(player.place())
                .ok()
                .and_then(|place| 1_u128.checked_shl(place))
                .unwrap_or(0),
        )
    }

    fn maybe(player: Option<PlayerId>) -> Self {
        player.map_or(NOBODY, Self::of)
    }

    const fn meets(self, other: Self) -> bool {
        self.0 & other.0 != 0
    }

    const fn both(self, other: Self) -> Self {
        Self(self.0 & other.0)
    }

    const fn except(self, other: Self) -> Self {
        Self(self.0 & !other.0)
    }
}

impl BitOr for Marks {
    type Output = Self;

    fn bitor(self, other: Self) -> Self {
        Self(self.0 | other.0)
    }
}

const ONCE_MARKS: [(Action, Marks); 4] = [
    (Action::Blitz, BLITZ),
    (Action::Foul, FOUL),
    (Action::Pass, PASS),
    (Action::Handoff, HANDOFF),
];

fn action_mark(action: Action) -> Marks {
    ONCE_MARKS
        .iter()
        .find(|(marked, _)| *marked == action)
        .map_or(NOBODY, |(_, mark)| *mark)
}

fn once_actions(board: &Board) -> Marks {
    let hits = if board.rivals.len() == 1 {
        BLITZ | FOUL
    } else {
        NOBODY
    };
    let throws = if board.balls.is_single() {
        PASS | HANDOFF
    } else {
        NOBODY
    };
    hits | throws
}

struct Planned {
    mates: Marks,
    spends: Marks,
    value: f64,
}

struct Options {
    player: PlayerId,
    own: Marks,
    plans: Vec<Planned>,
}

type Best = Vec<(Marks, f64)>;

pub struct Turn {
    planned: Vec<Options>,
    pub total: f64,
    once: Marks,
    reactors: Marks,
    ball: Option<Square>,
    kept_back: f64,
    left: RefCell<Vec<(PlayerId, f64)>>,
}

fn mate_of(plan: &Activation) -> Option<PlayerId> {
    if let Intent::Handoff { to: mate, .. }
    | Intent::Pass { to: mate, .. }
    | Intent::Fumblerooski { receiver: mate, .. }
    | Intent::ThrowTeammate(Throw { mate, .. }) = &plan.intent
    {
        return Some(mate.id);
    }
    None
}

fn partners_of(plan: &Activation) -> Marks {
    if let Intent::ThrowTeammate(Throw { mate, .. }) = &plan.intent {
        return Marks::of(mate.id);
    }
    if let Intent::Reposition {
        role: Role::Throw,
        partner: Some(partner),
        ..
    } = &plan.intent
    {
        return Marks::of(partner.id);
    }
    NOBODY
}

const fn claims_ball(plan: &Activation) -> bool {
    matches!(
        plan.intent,
        Intent::Pickup { .. } | Intent::SecureBall { .. }
    )
}

const fn moves_ball(plan: &Activation) -> bool {
    claims_ball(plan)
        || matches!(
            plan.intent,
            Intent::Carrier { .. }
                | Intent::Handoff { .. }
                | Intent::Pass { .. }
                | Intent::Punt { .. }
                | Intent::ThrowTeammate(_)
                | Intent::Fumblerooski { .. }
        )
}

fn claims_of(plan: &Activation) -> Marks {
    partners_of(plan)
        | if claims_ball(plan) {
            LOOSE_BALL
        } else {
            NOBODY
        }
}

fn mates_of(plan: &Activation) -> Marks {
    let mate = Marks::maybe(mate_of(plan));
    if let Intent::Handoff {
        launcher: Some(other),
        ..
    }
    | Intent::Reposition {
        partner: Some(other),
        ..
    } = &plan.intent
    {
        return mate | Marks::of(other.id);
    }
    mate
}

fn does_change_board(ball: Option<Square>, plan: &Activation) -> bool {
    if moves_ball(plan) {
        return true;
    }
    let Some(ball) = ball else {
        return false;
    };
    let is_near = |at| distance(at, ball) <= NEAR_BALL;
    if let Some(target) = plan.intent.target() {
        return is_near(target.at);
    }
    if let Intent::Bomb { aim } = plan.intent {
        return is_near(aim);
    }
    let Intent::MultipleBlock { targets } = &plan.intent else {
        return false;
    };
    targets.iter().any(|target| is_near(target.at))
}

fn reactors_of(board: &Board, planned: &[Options]) -> Marks {
    let ball = first_ball(board).at();
    let does_plan = |player: PlayerId| {
        let own = planned.iter().find(|options| options.player == player);
        own.is_some_and(|options| options.plans.iter().any(|plan| plan.value > 0.0))
    };
    let can_react = |player: &&FieldPlayer| {
        standing(player)
            && ball.is_none_or(|ball| distance(player.at, ball) <= i32::from(player.stats.ma) + 3)
            && does_plan(player.id)
    };
    board
        .ours()
        .iter()
        .filter(can_react)
        .fold(NOBODY, |all, player| all | Marks::of(player.id))
}

#[derive(Clone, Copy, PartialEq, Eq)]
struct Keeping {
    without: Marks,
    used: Marks,
    named: Marks,
}

impl Keeping {
    const fn all_but(without: Marks) -> Self {
        Self {
            without,
            used: NOBODY,
            named: NOBODY,
        }
    }

    fn after(once: Marks, plan: &Activation) -> Self {
        let player = Marks::of(plan.player.id);
        let ball = if claims_ball(plan) {
            LOOSE_BALL
        } else {
            NOBODY
        };
        Self {
            without: player | partners_of(plan),
            used: action_mark(plan.action).both(once) | ball,
            named: player | mates_of(plan),
        }
    }

    const fn does_keep(&self, plan: &Planned) -> bool {
        !plan.spends.meets(self.used) && !plan.mates.meets(self.named)
    }
}

fn raise(best: &mut Best, spent: Marks, value: f64) {
    match best.iter_mut().find(|(held, _)| *held == spent) {
        Some((_, held)) => *held = held.max(value),
        None => best.push((spent, value)),
    }
}

fn drop_beaten(best: &mut Best) {
    let free = best.first().map_or(0.0, |(_, free)| *free);
    best.retain(|(spent, value)| *spent == NOBODY || *value > free);
}

fn options_of(options: &Options, keeping: &Keeping, held: &mut Best) {
    held.clear();
    held.push((NOBODY, 0.0));
    for plan in options.plans.iter().filter(|plan| keeping.does_keep(plan)) {
        raise(held, plan.spends.except(keeping.without), plan.value);
    }
    drop_beaten(held);
}

fn with_options(best: &Best, options: &Best, next: &mut Best) {
    next.clear();
    for (used, value) in best {
        for (spent, gain) in options.iter().filter(|(spent, _)| !used.meets(*spent)) {
            raise(next, *used | *spent, value + gain);
        }
    }
    drop_beaten(next);
}

fn kept(planned: &[Options], keeping: &Keeping) -> f64 {
    let mut best = Best::from([(NOBODY, 0.0)]);
    let (mut next, mut held) = (Best::new(), Best::new());
    for options in planned
        .iter()
        .filter(|options| !options.own.meets(keeping.without))
    {
        options_of(options, keeping, &mut held);
        with_options(&best, &held, &mut next);
        core::mem::swap(&mut best, &mut next);
    }
    best.iter().fold(0.0, |most, (_, value)| most.max(*value))
}

fn planned_of((plan, value): (&Activation, f64), player: PlayerId, once: Marks) -> Planned {
    let spends = Marks::of(player) | action_mark(plan.action).both(once) | claims_of(plan);
    Planned {
        mates: mates_of(plan),
        spends,
        value,
    }
}

pub struct Alone<'b> {
    pub player: &'b FieldPlayer,
    pub plans: Vec<Activation>,
}

#[must_use]
pub fn turn_of(c: &Context, alone: &[Alone], priced: impl Fn(&Activation) -> f64) -> Turn {
    let once = once_actions(&c.board);
    let options = |Alone { player, plans }: &Alone| Options {
        player: player.id,
        own: Marks::of(player.id),
        plans: plans
            .iter()
            .map(|plan| planned_of((plan, priced(plan)), player.id, once))
            .collect(),
    };
    let mut planned: Vec<Options> = alone.iter().map(options).collect();
    let claimed = |options: &Options| {
        options
            .plans
            .iter()
            .fold(NOBODY, |all, plan| all | plan.spends.except(options.own))
    };
    let shared = planned
        .iter()
        .fold(NOBODY, |all, options| all | claimed(options));
    for plan in planned.iter_mut().flat_map(|options| &mut options.plans) {
        plan.spends = plan.spends.both(shared);
    }
    Turn {
        total: kept(&planned, &Keeping::all_but(NOBODY)),
        reactors: reactors_of(&c.board, &planned),
        planned,
        once,
        ball: first_ball(&c.board).at(),
        kept_back: c.w.kept_back,
        left: RefCell::default(),
    }
}

#[must_use]
pub fn turn_left(turn: &Turn, player: &FieldPlayer) -> f64 {
    let known = turn
        .left
        .borrow()
        .iter()
        .find(|(held, _)| *held == player.id)
        .map(|(_, left)| *left);
    known.unwrap_or_else(|| {
        let left = kept(&turn.planned, &Keeping::all_but(Marks::of(player.id)));
        turn.left.borrow_mut().push((player.id, left));
        left
    })
}

fn option_value(turn: &Turn, plan: &Activation) -> f64 {
    if turn.kept_back == 0.0 || !does_change_board(turn.ball, plan) {
        return 0.0;
    }
    let busy = Marks::of(plan.player.id) | Marks::maybe(mate_of(plan));
    turn.kept_back * f64::from(turn.reactors.except(busy).0.count_ones())
}

#[must_use]
pub fn rank_turn(
    mut plans: Vec<Activation>,
    turn: &Turn,
    tie: impl Fn(&Activation, &Activation) -> Ordering,
) -> Vec<Activation> {
    let mut known: Vec<(Keeping, f64)> = Vec::new();
    let mut kept_after = |plan: &Activation| {
        let keeping = Keeping::after(turn.once, plan);
        if let Some((_, value)) = known.iter().find(|(held, _)| *held == keeping) {
            return *value;
        }
        let value = kept(&turn.planned, &keeping);
        known.push((keeping, value));
        value
    };
    for plan in &mut plans {
        let value = plan.value + kept_after(plan) + option_value(turn, plan);
        plan.own = Some(plan.value);
        plan.value = value;
    }
    let falling = |a: f64, b: f64| b.partial_cmp(&a).unwrap_or(Ordering::Equal);
    let own = |plan: &Activation| plan.own.unwrap_or(plan.value);
    plans.sort_by(|a, b| {
        falling(a.value, b.value)
            .then_with(|| falling(own(a), own(b)))
            .then_with(|| tie(a, b))
    });
    plans
}

#[must_use]
pub fn charge_moves(mut plans: Vec<Activation>, turn: &Turn) -> Vec<Activation> {
    for plan in &mut plans {
        if let Some(route) = plan.intent.route() {
            plan.value -= fall_risk(route) * turn_left(turn, &plan.player);
        }
    }
    plans.retain(|plan| plan.value > 0.0);
    plans
}
