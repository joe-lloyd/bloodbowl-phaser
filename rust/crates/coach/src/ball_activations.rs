use alloc::{rc::Rc, vec::Vec};

use domain::{
    ids::PlayerId,
    managers::movement_shared::movement_used,
    rules::{
        pass_range::{PassType, range_value},
        pitch_squares::{is_wall_square, obstacle_kind_at},
        roll_preview::{CatchTargetArgs, catch_target},
    },
    skill::Skill,
    skills::{contexts::CatchOrigin, reroll_arbiter::skill_reroll_available, rules::keywords::matches_keyword},
    square::Square,
    state::{
        player::Player,
        words::{Action, Stat},
    },
    variants::StallingPenalty,
};

use crate::{
    activation::{Activation, Intent, Role, Tier},
    activation_context::{Context, Goal, best_reach, crowd, gamble, score_chance_of, threats, tier_for},
    board::{Board, FieldPlayer, can_carry, carried_by, neighbours, on_pitch, sideline_gap, standing, to_goal},
    board_memo::Family,
    cells::{Key, key},
    chance::{IMPOSSIBLE, Outcome, RollKind, RollTarget, Sequence, Stage, pass_roll, sequence_outcome},
    feeding::{FeedingCostArgs, UnfedChanceArgs, feeding_cost, move_feeding_cost, unfed_chance},
    late_plans::{ScoringValueArgs, exposure_cost, late_move_value, mark_risk, scoring_value},
    late_reach::next_turn_reach,
    routes::{Route, Routes, fall_risk},
    set_piece_rolls::{PassCard, catch_roll_for, set_piece_cards},
    stall_plans::{Stall, stall_of},
    teammate_activations::launch_ready,
    throw_spots::{SpotArgs, ThrowSpot, ThrowStand, throw_spots, throw_squares},
    weights::Weights,
};

pub const CORNERS: [Square; 4] = [Square::new(-1, -1), Square::new(-1, 1), Square::new(1, -1), Square::new(1, 1)];
pub const CARRY_TURNS: i32 = 3;
const ANIMOSITY_PASSES: f64 = 5.0 / 6.0;
const RECEIVER_SHARE: f64 = 0.4;
const FREE_RUN: f64 = 0.99;
const WORTH_MOVING: f64 = 0.5;

fn shelters(board: &Board, at: Square) -> bool {
    let format = &board.game.format;
    is_wall_square(format, at) || obstacle_kind_at(format, at).is_some()
}

fn corner_held(board: &Board, corner: Square, carrier: &FieldPlayer) -> Option<bool> {
    if !on_pitch(&board.game.format, corner) {
        return Some(shelters(board, corner));
    }
    let there = board.occupant(corner)?;
    Some(there.team == board.us && standing(there) && there.id != carrier.id)
}

fn cage_corners(c: &Context, at: Square, carrier: &FieldPlayer) -> i32 {
    let is_free = |mate: &&FieldPlayer| mate.id != carrier.id && standing(mate) && c.available.has(mate.id);
    let does_reach = |mate: &FieldPlayer, corner| {
        let routes = c.move_routes(mate);
        routes.get(corner).is_some_and(|route| gamble(c, route, c.w.cage_corner) > 0.0)
    };
    let mut used: Vec<PlayerId> = Vec::new();
    let mut cage = 0;
    for corner in CORNERS.map(|step| at.plus(step)) {
        if let Some(is_held) = corner_held(&c.board, corner, carrier) {
            cage += i32::from(is_held);
            continue;
        }
        let mut helpers = c.board.ours().iter().filter(is_free).filter(|mate| !used.contains(&mate.id));
        if let Some(helper) = helpers.find(|mate| does_reach(mate, corner)) {
            used.push(helper.id);
            cage += 1;
        }
    }
    cage
}

fn sideline_cost(board: &Board, w: &Weights, at: Square) -> f64 {
    let edge = sideline_gap(board, at);
    if board.game.format.layout.has_walled_sidelines {
        return if edge == 0 { w.wall_side } else { 0.0 };
    }
    match edge {
        0 => w.sideline,
        1 => w.sideline / 3.0,
        _ => 0.0,
    }
}

struct Covers;

impl Family for Covers {
    type Key = (u32, Key);
    type Value = f64;
}

fn carrier_cover(c: &Context, at: Square, carrier: &FieldPlayer) -> f64 {
    let place = (c.board.serial_of(carrier), key(at));
    c.memo.get_or::<Covers>(place, || cover_of(c, at, carrier))
}

fn cover_of(c: &Context, at: Square, carrier: &FieldPlayer) -> f64 {
    let Context { board, w, .. } = c;
    if board.opponent_turns_left == 0 {
        return launch_ready(c, carrier, at);
    }
    let cage = cage_corners(c, at, carrier);
    let exposed = if cage >= 3 { 0.0 } else { 1.0 - f64::from(cage) / 4.0 };
    let marks = if w.cage_walk > 0.0 { mark_risk(c, carrier, at) } else { f64::from(board.marks_at(at)) };
    -marks * w.carrier_marked - f64::from(threats(board, at)) * w.carrier_threat * exposed
        + f64::from(cage.min(4)) * w.cage_corner
        - sideline_cost(board, w, at)
        - exposure_cost(c, carrier, at)
        + launch_ready(c, carrier, at)
}

#[must_use]
pub fn carrier_square(c: &Context, at: Square, carrier: &FieldPlayer) -> f64 {
    let is_waiting = c.board.turns_left == 0 || c.goal == Goal::Protect;
    let progress = if is_waiting { 0.0 } else { c.w.advance * c.urgency };
    -f64::from(to_goal(&c.board, at)) * progress + carrier_cover(c, at, carrier)
}

fn pressure(c: &Context, carrier: &FieldPlayer) -> f64 {
    (-carrier_cover(c, carrier.at, carrier)).max(0.0)
}

fn space_gain(c: &Context, carrier: &FieldPlayer, mate: &FieldPlayer) -> f64 {
    if c.board.turns_left == 0 {
        return 0.0;
    }
    let pressed = crowd(&c.board, carrier.at);
    f64::from((pressed - crowd(&c.board, mate.at)).max(0)) * c.w.sideways
}

#[must_use]
pub fn pace_worth(c: &Context, faster: i32, turns: i32) -> f64 {
    if c.goal == Goal::Protect {
        return 0.0;
    }
    c.w.carrier_pace * f64::from(faster) * f64::from(c.board.turns_left.min(turns))
}

fn handover_pace(c: &Context, from: &Player, to: &Player) -> f64 {
    pace_worth(c, next_turn_reach(to) - next_turn_reach(from), CARRY_TURNS)
}

fn best_score(c: &Context, carrier: &FieldPlayer) -> Option<(Route, f64)> {
    let routes = c.routes(carrier);
    let scoring = routes.iter().filter(|route| to_goal(&c.board, route.to) == 0);
    let priced = scoring.map(|route| {
        let unfed = unfed_chance(c, UnfedChanceArgs { player: carrier, action: Action::Move, at: route.to });
        (route, route.chance() * (1.0 - unfed))
    });
    let best = priced.reduce(|best, next| {
        let is_better = best.1.total_cmp(&next.1).then_with(|| next.0.squares.cmp(&best.0.squares)).is_lt();
        if is_better { next } else { best }
    });
    best.map(|(route, success)| (route.clone(), success))
}

fn is_underway(board: &Board, carrier: &Player) -> bool {
    movement_used(board.game, carrier.id) > 0
        && board.game.active.as_ref().is_some_and(|active| active.player == carrier.id)
}

fn score_activation(c: &Context, carrier: &FieldPlayer) -> Option<Activation> {
    let Context { board, w, .. } = c;
    let (route, success) = best_score(c, carrier)?;
    let scored = ScoringValueArgs {
        chance: success,
        player: carrier,
        ball_loss: w.ball_loss,
        fall_chance: fall_risk(&route),
        held: route.stopped(),
    };
    let fed = FeedingCostArgs { player: carrier, action: Action::Move, at: route.to, carrying: Some(true) };
    let value = scoring_value(c, &scored) + success * pressure(c, carrier) - feeding_cost(c, fed);
    let is_sure = board.turns_left == 0 || (value > 0.0 && is_underway(board, carrier));
    Some(Activation {
        player: carrier.clone(),
        action: Action::Move,
        tier: if is_sure { Tier::Score } else { tier_for(route.chance(), w.safe_score, Tier::Score) },
        value,
        own: None,
        rolls: route.rolls(),
        intent: Intent::Score { route },
    })
}

struct CarrierMove {
    route: Route,
    value: f64,
}

#[derive(Default)]
struct CarrierMoves {
    safe: Option<CarrierMove>,
    risky: Option<CarrierMove>,
}

struct Carrying<'b, 'a> {
    c: &'b Context<'a>,
    carrier: &'b FieldPlayer,
    here: f64,
    farthest: i32,
}

fn improve(best: &mut Option<CarrierMove>, route: &Route, value: f64) {
    if value > best.as_ref().map_or(0.0, |best| best.value) {
        *best = Some(CarrierMove { route: route.clone(), value });
    }
}

impl<'b, 'a> Carrying<'b, 'a> {
    fn of(c: &'b Context<'a>, carrier: &'b FieldPlayer) -> Self {
        let back = if c.board.marks_at(carrier.at) > 0 { 2 } else { 0 };
        let farthest = to_goal(&c.board, carrier.at) + back;
        Self { c, carrier, here: carrier_square(c, carrier.at, carrier), farthest }
    }

    fn may_go(&self, route: &Route) -> bool {
        let goal = to_goal(&self.c.board, route.to);
        goal != 0 && goal <= self.farthest
    }

    fn price(&self, route: &Route) -> (f64, f64) {
        let Self { c, carrier, here, .. } = *self;
        let gain = carrier_square(c, route.to, carrier) - here;
        let ordinary =
            gamble(c, route, gain) - fall_risk(route) * c.w.ball_loss - move_feeding_cost(c, carrier, route.to);
        (gain, late_move_value(c, carrier, (route, ordinary)))
    }

    fn moves(&self, plain: &Rc<Routes>, routes: &Rc<Routes>) -> CarrierMoves {
        let mut moves = CarrierMoves::default();
        for route in plain.iter().filter(|route| self.may_go(route)) {
            let (gain, value) = self.price(route);
            if route.chance() < self.c.w.safe_move {
                improve(&mut moves.risky, route, value);
            } else if gain > WORTH_MOVING {
                improve(&mut moves.safe, route, value);
            }
        }
        if !Rc::ptr_eq(plain, routes) {
            for route in routes.iter().filter(|route| self.may_go(route) && route.chance() < 1.0) {
                let (_, value) = self.price(route);
                improve(&mut moves.risky, route, value);
            }
        }
        moves
    }
}

fn carrier_plan(carrier: &FieldPlayer, picked: CarrierMove, tier: Tier) -> Activation {
    let CarrierMove { route, value } = picked;
    Activation {
        player: carrier.clone(),
        action: Action::Move,
        tier,
        value,
        own: None,
        rolls: route.rolls(),
        intent: Intent::Carrier { route },
    }
}

#[must_use]
pub fn carrier_activations(c: &Context, carrier: &FieldPlayer) -> Vec<Activation> {
    let score = score_activation(c, carrier);
    if let Some(stalled) = score.as_ref().and_then(|score| stall_plans(c, carrier, score)) {
        return stalled;
    }
    let moves = Carrying::of(c, carrier).moves(&c.plain_routes(carrier), &c.routes(carrier));
    let safe = moves.safe.map(|picked| carrier_plan(carrier, picked, Tier::Carrier));
    let risky = moves.risky.map(|picked| carrier_plan(carrier, picked, Tier::Risky));
    score.into_iter().chain(safe).chain(risky).collect()
}

#[must_use]
pub fn animosity_passes(carrier: &Player, mate: &Player) -> f64 {
    let does_mind =
        carrier.has(Skill::Animosity) && matches_keyword(mate, carrier.skills.parameter(Skill::Animosity));
    if does_mind { ANIMOSITY_PASSES } else { 1.0 }
}

#[must_use]
pub fn stalls(c: &Context, carrier: &FieldPlayer) -> bool {
    let board = &c.board;
    let can_stall = (1..=2).contains(&board.turns_left)
        && board.lead > 0.0
        && board.game.format.rules.stalling_penalty != StallingPenalty::Bottle;
    if !can_stall {
        return false;
    }
    let reach = carrier.stats.get(Stat::Ma);
    let is_safe = |at| {
        let goal = to_goal(board, at);
        goal > 0 && goal < reach && board.marks_at(at) == 0 && threats(board, at) == 0
    };
    is_safe(carrier.at)
        || c.plain_routes(carrier).iter().any(|route| is_safe(route.to) && route.chance() >= FREE_RUN)
}

fn stall_plans(c: &Context, carrier: &FieldPlayer, score: &Activation) -> Option<Vec<Activation>> {
    let Stall { reply, hold, park } = stall_of(c, carrier)?;
    let route = score.intent.route()?;
    let escape = pressure(c, carrier) + reply;
    let now = score.value - route.chance() * escape;
    let parked = park.as_ref().map_or(f64::NEG_INFINITY, |park| park.value);
    if now >= parked.max(hold) {
        return None;
    }
    let plan = park.filter(|park| park.value > hold).map(|park| {
        let tier = tier_for(park.route.chance(), c.w.safe_move, Tier::Carrier);
        carrier_plan(carrier, CarrierMove { value: park.value - hold, route: park.route }, tier)
    });
    Some(plan.into_iter().collect())
}

fn end_zone_route(c: &Context, from: Square, mate: &FieldPlayer) -> Option<Route> {
    let Context { board, w, .. } = c;
    let does_carry = |kind| matches!(kind, Some(PassType::QuickPass | PassType::ShortPass | PassType::LongPass));
    let is_open = |route: &&Route| {
        to_goal(board, route.to) == 0
            && board.marks_at(route.to) == 0
            && does_carry(range_value(from, route.to))
            && gamble(c, *route, w.touchdown * RECEIVER_SHARE) > 0.0
    };
    let routes = c.move_routes(mate);
    let open = routes.iter().filter(is_open);
    open.reduce(|best, route| if route.chance() > best.chance() { route } else { best }).cloned()
}

pub fn ball_mates<'b>(c: &'b Context, carrier: &FieldPlayer) -> impl Iterator<Item = &'b FieldPlayer> + use<'b> {
    let own = carrier.id;
    let board = &c.board;
    board.ours().iter().filter(move |mate| {
        mate.id != own && standing(mate) && can_carry(mate) && carried_by(board, mate.id).is_none()
    })
}

fn deep_receiver(c: &Context, carrier: &FieldPlayer, mate: &FieldPlayer) -> Option<Activation> {
    if !c.available.allows(mate.id, Action::Move) || to_goal(&c.board, mate.at) == 0 {
        return None;
    }
    let route = end_zone_route(c, carrier.at, mate)?;
    Some(Activation {
        player: mate.clone(),
        action: Action::Move,
        tier: Tier::Handoff,
        value: gamble(c, &route, c.w.touchdown * RECEIVER_SHARE),
        own: None,
        rolls: route.rolls(),
        intent: Intent::Reposition { role: Role::Receiver, route, partner: Some(carrier.clone()) },
    })
}

#[must_use]
pub fn deep_receiver_activations(c: &Context, carrier: &FieldPlayer) -> Vec<Activation> {
    if !c.available.allows(carrier.id, Action::Pass) {
        return Vec::new();
    }
    let plans = ball_mates(c, carrier).filter_map(|mate| deep_receiver(c, carrier, mate));
    plans.reduce(|best, plan| if plan.value > best.value { plan } else { best }).into_iter().collect()
}

#[derive(Clone)]
pub enum Approach {
    Here,
    Along(Route),
}

impl Approach {
    #[must_use]
    pub const fn route(&self) -> Option<&Route> {
        match self {
            Self::Here => None,
            Self::Along(route) => Some(route),
        }
    }

    #[must_use]
    pub fn rolls(&self) -> Vec<RollTarget> {
        self.route().map(Route::rolls).unwrap_or_default()
    }
}

#[must_use]
pub fn approach_to(c: &Context, carrier: &FieldPlayer, mate: &FieldPlayer) -> Option<Approach> {
    if carrier.at.is_beside(mate.at) {
        return Some(Approach::Here);
    }
    let routes = c.routes(carrier);
    let near = neighbours(&c.board.game.format, mate.at).filter_map(|at| routes.get(at));
    let best = near.reduce(|best, route| if route.chance() > best.chance() { route } else { best });
    best.cloned().map(Approach::Along)
}

struct Legs<'b, 'a> {
    c: &'b Context<'a>,
    carrier: &'b FieldPlayer,
    mate: &'b FieldPlayer,
    first: Vec<RollTarget>,
    catch_roll: i32,
}

type RollLists = Rc<[Vec<RollTarget>]>;

struct Finishes;

impl Family for Finishes {
    type Key = PlayerId;
    type Value = RollLists;
}

fn finishes_of(c: &Context, mate: &FieldPlayer) -> RollLists {
    let routes = c.routes(mate);
    let mut lists: Vec<Vec<RollTarget>> = Vec::new();
    for route in routes.iter().filter(|route| to_goal(&c.board, route.to) == 0) {
        let rolls = route.rolls();
        if rolls.is_empty() {
            return [rolls].into();
        }
        if !lists.contains(&rolls) {
            lists.push(rolls);
        }
    }
    lists.into()
}

impl Legs<'_, '_> {
    fn catch(&self) -> RollTarget {
        RollTarget::of(RollKind::Catch, self.catch_roll)
    }

    fn outcome(&self, finish: &[RollTarget]) -> Outcome {
        let Self { c, carrier, mate, .. } = self;
        let last: Vec<RollTarget> = [self.catch()].into_iter().chain(finish.iter().copied()).collect();
        let stages = [Stage { player: carrier, rolls: &self.first }, Stage { player: mate, rolls: &last }];
        let sequence = Sequence { stages: &stages, team_reroll: c.team_reroll };
        sequence_outcome(sequence, |player, skill| skill_reroll_available(c.board.game, player.id, skill))
    }

    fn scoring(&self, reached: Outcome) -> Outcome {
        let Self { c, mate, .. } = self;
        if to_goal(&c.board, mate.at) == 0 {
            return reached;
        }
        let lists = c.shared_memo().get_or::<Finishes>(mate.id, || finishes_of(c, mate));
        if lists.first().is_some_and(Vec::is_empty) {
            return reached;
        }
        let runs = lists.iter().map(|finish| self.outcome(finish));
        let best = runs.reduce(|best, run| if run.success > best.success { run } else { best });
        best.unwrap_or(Outcome { success: IMPOSSIBLE, held: reached.held })
    }
}

#[derive(Clone, Copy)]
struct Handover<'b> {
    carrier: &'b FieldPlayer,
    reach: f64,
    escape: f64,
}

impl<'b> Handover<'b> {
    fn of(c: &Context, carrier: &'b FieldPlayer) -> Self {
        Self { carrier, reach: best_reach(c, carrier), escape: pressure(c, carrier) }
    }

    fn progress(&self, c: &Context, mate: &FieldPlayer) -> f64 {
        (self.reach - best_reach(c, mate)) * c.w.advance * c.urgency
            + space_gain(c, self.carrier, mate)
            + handover_pace(c, self.carrier, mate)
    }
}

fn is_too_little(c: &Context, scoring: f64, progress: f64) -> bool {
    scoring == 0.0 && (c.board.turns_left == 0 || progress < 0.0)
}

fn handoff_to(c: &Context, handover: Handover, mate: &FieldPlayer) -> Option<Activation> {
    let Context { board, w, .. } = c;
    let Handover { carrier, escape, .. } = handover;
    let score_chance = score_chance_of(c, mate);
    let progress = handover.progress(c, mate);
    if is_too_little(c, score_chance, progress - w.advance * 2.0) {
        return None;
    }
    let approach = approach_to(c, carrier, mate)?;
    let args = CatchTargetArgs { player: mate, opponents: board.theirs(), origin: CatchOrigin::Handoff };
    let legs = Legs { c, carrier, mate, first: approach.rolls(), catch_roll: catch_target(board.game, &args) };
    let reached = legs.outcome(&[]);
    let is_scoring = score_chance > 0.0;
    let Outcome { success: chance, held } = if is_scoring { legs.scoring(reached) } else { reached };
    let transfer = Transfer { is_scoring, chance, escape, progress, reach: reached.success, held };
    let catch = legs.catch();
    Some(Activation {
        player: carrier.clone(),
        action: Action::Handoff,
        tier: tier_for(chance, if is_scoring { w.safe_score } else { w.safe_move }, Tier::Handoff),
        value: animosity_passes(carrier, mate) * (transfer_value(c, carrier, &transfer) - 1.0),
        own: None,
        rolls: legs.first.into_iter().chain([catch]).collect(),
        intent: Intent::Handoff { to: mate.clone(), route: approach.route().cloned(), launcher: None },
    })
}

#[must_use]
pub fn handoff_activations(c: &Context, carrier: &FieldPlayer) -> Vec<Activation> {
    if !c.available.allows(carrier.id, Action::Handoff) {
        return Vec::new();
    }
    let handover = Handover::of(c, carrier);
    let mates = ball_mates(c, carrier).filter(|mate| c.available.has(mate.id));
    mates.filter_map(|mate| handoff_to(c, handover, mate)).collect()
}

#[derive(Clone)]
pub struct Thrown {
    pub route: Option<Route>,
    pub chance: f64,
    pub held: f64,
    pub score_chance: f64,
    pub rolls: Vec<RollTarget>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub enum Receiver {
    Scoring,
    Helping,
}

fn price_throw(legs: &Legs, spot: &ThrowSpot, receiver: Receiver) -> (f64, f64, f64) {
    let reached = legs.outcome(&[]);
    let finish = match receiver {
        Receiver::Scoring => Some(legs.scoring(reached)),
        Receiver::Helping => None,
    };
    let stopped_after_catch = finish.map_or(0.0, |finish| finish.held - reached.held);
    (
        reached.success * spot.intercepted,
        reached.held + spot.intercepted * stopped_after_catch,
        finish.map_or(0.0, |finish| finish.success * spot.intercepted),
    )
}

#[must_use]
pub fn best_throw(args: SpotArgs, throw_from: &[ThrowStand], receiver: Receiver) -> Option<Thrown> {
    let SpotArgs { c, carrier, mate, card } = args;
    let catch_roll = catch_roll_for(&c.board, mate, card);
    let mut best: Option<Thrown> = None;
    for spot in throw_spots(args, throw_from) {
        let mut first = spot.stand.route.as_ref().map(Route::rolls).unwrap_or_default();
        first.push(pass_roll(carrier, spot.throw_roll, spot.strays));
        let legs = Legs { c, carrier, mate, first, catch_roll };
        let (chance, held, score_chance) = price_throw(&legs, &spot, receiver);
        let is_better = best.as_ref().is_none_or(|best| {
            score_chance > best.score_chance || (score_chance >= best.score_chance && chance > best.chance)
        });
        if is_better {
            let catch = legs.catch();
            let rolls = legs.first.into_iter().chain([catch]).collect();
            best = Some(Thrown { route: spot.stand.route.clone(), chance, held, score_chance, rolls });
        }
    }
    best
}

struct KnownThrows;

impl Family for KnownThrows {
    type Key = (PlayerId, PlayerId, bool, Receiver);
    type Value = Option<Rc<Thrown>>;
}

fn known_throw(args: SpotArgs, receiver: Receiver) -> Option<Rc<Thrown>> {
    let SpotArgs { c, carrier, mate, card } = args;
    let id = (carrier.id, mate.id, card == PassCard::SetPiece, receiver);
    c.shared_memo().get_or::<KnownThrows>(id, || best_throw(args, &throw_squares(c, carrier), receiver).map(Rc::new))
}

fn priced_pass(args: SpotArgs, handover: Handover, (receiver, progress): (Receiver, f64)) -> Option<Activation> {
    let SpotArgs { c, carrier, mate, card } = args;
    let best = known_throw(args, receiver)?;
    let is_scoring = receiver == Receiver::Scoring;
    let chance = if is_scoring { best.score_chance } else { best.chance };
    let transfer =
        Transfer { is_scoring, chance, escape: handover.escape, progress, reach: best.chance, held: best.held };
    let price = match card {
        PassCard::SetPiece => c.w.set_piece,
        PassCard::None => 0.0,
    };
    Some(Activation {
        player: carrier.clone(),
        action: Action::Pass,
        tier: tier_for(chance, if is_scoring { c.w.safe_score } else { c.w.safe_move }, Tier::Handoff),
        value: transfer_value(c, carrier, &transfer) - 2.0 - price,
        own: None,
        rolls: best.rolls.clone(),
        intent: Intent::Pass {
            to: mate.clone(),
            route: best.route.clone(),
            set_piece: card == PassCard::SetPiece,
            hail_mary: false,
        },
    })
}

fn pass_to(c: &Context, handover: Handover, mate: &FieldPlayer) -> Option<Activation> {
    let carrier = handover.carrier;
    let is_in_end_zone = to_goal(&c.board, mate.at) == 0;
    if !is_in_end_zone && !c.available.has(mate.id) {
        return None;
    }
    let score_chance = if is_in_end_zone { 1.0 } else { score_chance_of(c, mate) };
    let progress = handover.progress(c, mate);
    if is_too_little(c, score_chance, progress - c.w.advance * 4.0) {
        return None;
    }
    let receiver = if score_chance > 0.0 { Receiver::Scoring } else { Receiver::Helping };
    let pass = |card: &PassCard| priced_pass(SpotArgs { c, carrier, mate, card: *card }, handover, (receiver, progress));
    let passes = set_piece_cards(&c.board).iter().filter_map(pass);
    let mut best = passes.reduce(|best, pass| if pass.value > best.value { pass } else { best })?;
    best.value *= animosity_passes(carrier, mate);
    Some(best)
}

#[must_use]
pub fn pass_activations(c: &Context, carrier: &FieldPlayer) -> Vec<Activation> {
    if !c.available.allows(carrier.id, Action::Pass) {
        return Vec::new();
    }
    let handover = Handover::of(c, carrier);
    ball_mates(c, carrier).filter_map(|mate| pass_to(c, handover, mate)).collect()
}

struct Transfer {
    is_scoring: bool,
    chance: f64,
    escape: f64,
    progress: f64,
    reach: f64,
    held: f64,
}

fn transfer_value(c: &Context, player: &FieldPlayer, transfer: &Transfer) -> f64 {
    let Transfer { is_scoring, chance, escape, progress, reach, held } = *transfer;
    if is_scoring {
        let args = ScoringValueArgs { held, ..ScoringValueArgs::of(player, chance, c.w.ball_loss) };
        return scoring_value(c, &args) + chance * escape;
    }
    gamble(c, chance, progress) + held * (c.turnover + c.w.own_down) - (1.0 - reach - held) * c.w.ball_loss
}
