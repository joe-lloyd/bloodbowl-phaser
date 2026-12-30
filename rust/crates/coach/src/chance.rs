use alloc::{vec, vec::Vec};

use domain::{
    ids::PlayerId,
    skill::Skill,
    skills::rules::{ball::safe_pass_holds, turn::loner_target},
    state::{player::Player, words::Stat},
};

use crate::block_dice::{BlockFaces, Chooser, PickedOdds, picked_face_odds};

pub const CERTAIN: f64 = 1.0;
pub const IMPOSSIBLE: f64 = 0.0;
const DIE_SIDES: f64 = 6.0;
const JUST_SHORT_AGAIN: f64 = 5.0 / 36.0;

macro_rules! roll_kinds {
    ($($kind:ident = $name:literal => $label:literal),+ $(,)?) => {
        domain::words!(RollKind { $($kind = $name),+ });

        impl RollKind {
            pub(crate) const fn label(self) -> &'static str {
                match self { $(Self::$kind => $label),+ }
            }
        }
    };
}

roll_kinds! {
    Dodge = "dodge" => "Dodge",
    Jump = "jump" => "Jump",
    Rush = "rush" => "Rush",
    Barricade = "barricade" => "Reckless crossing",
    Pickup = "pickup" => "Pick up",
    Catch = "catch" => "Catch",
    Secure = "secure" => "Secure the Ball",
    Pass = "pass" => "Pass",
    Throw = "throw" => "Throw Team-mate",
    Landing = "landing" => "Landing",
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct MovementCheck {
    pub grip: f64,
    pub clear: f64,
    pub steady: bool,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct RollTarget {
    pub kind: RollKind,
    pub target: i32,
    pub no_skill_reroll: bool,
    pub movement: Option<MovementCheck>,
    pub holds: f64,
    pub strays: f64,
}

impl RollTarget {
    #[must_use]
    pub const fn of(kind: RollKind, target: i32) -> Self {
        Self {
            kind,
            target,
            no_skill_reroll: false,
            movement: None,
            holds: IMPOSSIBLE,
            strays: IMPOSSIBLE,
        }
    }
}

#[must_use]
pub const fn d6(target: i32) -> f64 {
    match target {
        ..=2 => 5.0 / 6.0,
        3 => 4.0 / 6.0,
        4 => 3.0 / 6.0,
        5 => 2.0 / 6.0,
        6.. => 1.0 / 6.0,
    }
}

#[must_use]
pub fn with_reroll(chance: f64) -> f64 {
    chance + (1.0 - chance) * chance
}

#[must_use]
pub fn dodge_out(player: &Player) -> f64 {
    let roll = d6(player.stats.get(Stat::Ag));
    if player.has(Skill::Dodge) {
        with_reroll(roll)
    } else {
        roll
    }
}

#[must_use]
pub fn pass_roll(thrower: &Player, target: i32, strays: f64) -> RollTarget {
    let holds = f64::from(
        (1..=6)
            .map(|roll| i32::from(safe_pass_holds(thrower, roll)))
            .sum::<i32>(),
    ) / DIE_SIDES;
    RollTarget {
        holds,
        strays,
        ..RollTarget::of(RollKind::Pass, target)
    }
}

#[must_use]
pub fn team_reroll_works(player: &Player) -> f64 {
    loner_target(player).map_or(CERTAIN, d6)
}

const fn reroll_skill(kind: RollKind) -> Option<Skill> {
    match kind {
        RollKind::Dodge => Some(Skill::Dodge),
        RollKind::Rush => Some(Skill::SureFeet),
        RollKind::Pickup => Some(Skill::SureHands),
        RollKind::Catch => Some(Skill::Catch),
        RollKind::Pass => Some(Skill::Pass),
        RollKind::Jump
        | RollKind::Barricade
        | RollKind::Secure
        | RollKind::Throw
        | RollKind::Landing => None,
    }
}

const fn reroll_place(kind: RollKind) -> u8 {
    match kind {
        RollKind::Dodge => 1,
        RollKind::Rush => 2,
        RollKind::Pickup => 4,
        RollKind::Catch => 8,
        RollKind::Pass => 16,
        RollKind::Jump
        | RollKind::Barricade
        | RollKind::Secure
        | RollKind::Throw
        | RollKind::Landing => 0,
    }
}

const SKILLED: [RollKind; 5] = [
    RollKind::Dodge,
    RollKind::Rush,
    RollKind::Pickup,
    RollKind::Catch,
    RollKind::Pass,
];

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Rerolls {
    held: u8,
    pub works: f64,
    pub team: bool,
}

impl Rerolls {
    #[must_use]
    pub const fn with_team(self) -> Self {
        Self { team: true, ..self }
    }

    const fn covers(&self, roll: &RollTarget) -> bool {
        !roll.no_skill_reroll && self.held & reroll_place(roll.kind) != 0
    }
}

#[must_use]
pub fn rerolls_for(player: &Player, is_available: impl Fn(Skill) -> bool) -> Rerolls {
    let does_hold = |kind: RollKind| {
        reroll_skill(kind).is_some_and(|skill| player.has(skill) && is_available(skill))
    };
    let held = SKILLED
        .into_iter()
        .filter(|kind| does_hold(*kind))
        .fold(0, |held, kind| held | reroll_place(kind));
    Rerolls {
        held,
        works: team_reroll_works(player),
        team: false,
    }
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Outcome {
    pub success: f64,
    pub held: f64,
}

const FINISHED: Outcome = Outcome {
    success: CERTAIN,
    held: IMPOSSIBLE,
};

const PATHS: usize = 32;

#[derive(Clone, Copy)]
struct Choice<T> {
    team: T,
    alone: T,
}

impl<T> Choice<T> {
    fn with(self, has_team: bool) -> T {
        if has_team { self.team } else { self.alone }
    }
}

struct Uses {
    kinds: [Option<RollKind>; 5],
    count: usize,
}

impl Uses {
    fn of(rolls: &[RollTarget], rerolls: &Rerolls) -> Self {
        let mut uses = Self {
            kinds: [None; 5],
            count: 0,
        };
        let mut left = rerolls.held;
        for roll in rolls {
            if !roll.no_skill_reroll && left & reroll_place(roll.kind) != 0 {
                left &= !reroll_place(roll.kind);
                if let Some(kind) = uses.kinds.get_mut(uses.count) {
                    *kind = Some(roll.kind);
                    uses.count += 1;
                }
            }
        }
        uses
    }

    fn place(&self, roll: &RollTarget, rerolls: &Rerolls) -> Option<usize> {
        if !rerolls.covers(roll) {
            return None;
        }
        self.kinds.iter().position(|kind| *kind == Some(roll.kind))
    }
}

fn is_first(rolls: &[RollTarget], roll: &RollTarget) -> bool {
    !rolls
        .iter()
        .any(|earlier| earlier.kind == roll.kind && !earlier.no_skill_reroll)
}

fn step_back(after: &mut [Choice<f64>; PATHS], masks: usize, step: &OrdinaryStep) {
    let OrdinaryStep {
        chance: p,
        bit,
        works,
    } = *step;
    for mask in 0..masks.min(PATHS) {
        let Some(&next) = after.get(mask) else {
            return;
        };
        let spent = after
            .get(mask | bit)
            .copied()
            .filter(|_| mask & bit == 0 && bit != 0);
        let (team, alone) = match spent {
            Some(spent) => (p * spent.team, p * spent.alone),
            None => (works * p * next.alone, 0.0),
        };
        if let Some(held) = after.get_mut(mask) {
            *held = Choice {
                team: p * next.team + (1.0 - p) * team,
                alone: p * next.alone + (1.0 - p) * alone,
            };
        }
    }
}

struct OrdinaryStep {
    chance: f64,
    bit: usize,
    works: f64,
}

fn ordinary_chance(rolls: &[RollTarget], rerolls: &Rerolls) -> f64 {
    if !rerolls.team && rerolls.held == 0 {
        return rolls
            .iter()
            .rev()
            .fold(CERTAIN, |chance, roll| d6(roll.target) * chance);
    }
    let uses = Uses::of(rolls, rerolls);
    let mut after = [Choice {
        team: CERTAIN,
        alone: CERTAIN,
    }; PATHS];
    let mut live = uses.count;
    for (count, roll) in rolls.iter().enumerate().rev() {
        let place = uses.place(roll, rerolls);
        if let Some(place) =
            place.filter(|_| is_first(rolls.get(..count).unwrap_or_default(), roll))
        {
            live = place;
        }
        let bit = place.map_or(0, |place| 1 << place);
        step_back(
            &mut after,
            1 << live,
            &OrdinaryStep {
                chance: d6(roll.target),
                bit,
                works: rerolls.works,
            },
        );
    }
    let [first, ..] = after;
    first.with(rerolls.team)
}

#[derive(Clone, Copy)]
struct SequenceStep<'a> {
    roll: &'a RollTarget,
    works: f64,
    place: Option<usize>,
    places_before: usize,
}

#[derive(Clone, Copy)]
struct State {
    ahead: Choice<Outcome>,
    has_team: bool,
}

impl State {
    fn next(&self) -> Outcome {
        self.ahead.with(self.has_team)
    }
}

#[derive(Clone, Copy)]
struct Retry {
    works: f64,
    state: State,
}

fn rolled(roll: &RollTarget, pass: Outcome, retry: Option<(f64, Outcome)>) -> Outcome {
    let p = d6(roll.target);
    let RollTarget { holds, strays, .. } = *roll;
    let through = p + strays;
    let Some((works, after)) = retry else {
        return Outcome {
            success: through * pass.success,
            held: through * pass.held + holds,
        };
    };
    Outcome {
        success: p * pass.success
            + (1.0 - p) * works * through * after.success
            + (1.0 - works) * strays * pass.success,
        held: p * pass.held
            + (1.0 - p) * works * (through * after.held + holds)
            + (1.0 - works) * (holds + strays * pass.held),
    }
}

#[must_use]
pub fn roll_chance(roll: &RollTarget, works: f64) -> f64 {
    let retry = (works > 0.0).then_some((works, FINISHED));
    rolled(roll, FINISHED, retry).success
}

struct Movement {
    escape: f64,
    is_steady: bool,
    is_jump: bool,
    works: f64,
    result: Outcome,
}

impl Movement {
    fn advance(&mut self, chance: f64, rest: Outcome) {
        self.result.success += self.escape * chance * rest.success;
        self.result.held += self.escape * chance * rest.held;
    }

    fn save(&mut self, falls: f64, ones: f64, after: &State) {
        if !self.is_steady || falls <= 0.0 {
            return;
        }
        let short = if self.is_jump { falls.min(ones) } else { 0.0 };
        self.advance((falls - short) / DIE_SIDES, after.next());
        self.result.held += (self.escape * short) / DIE_SIDES;
        if !after.has_team {
            return;
        }
        let again = JUST_SHORT_AGAIN * self.works;
        self.advance((falls - short) * again, after.ahead.alone);
        self.result.held += self.escape * short * again;
    }
}

fn movement_outcome(
    check: MovementCheck,
    step: &SequenceStep,
    (state, retry): (State, Option<Retry>),
) -> Outcome {
    let MovementCheck {
        grip,
        clear,
        steady,
    } = check;
    let success = d6(step.roll.target);
    let mut movement = Movement {
        escape: 1.0 - grip,
        is_steady: steady,
        is_jump: step.roll.kind == RollKind::Jump,
        works: step.works,
        result: Outcome {
            success: 0.0,
            held: grip,
        },
    };
    movement.advance(clear, state.next());
    movement.save(success - clear, 0.0, &state);
    let Some(Retry {
        works,
        state: after,
    }) = retry
    else {
        movement.save(1.0 - success, 1.0 / DIE_SIDES, &state);
        return movement.result;
    };
    let retried = (1.0 - success) * works;
    movement.advance(retried * clear, after.next());
    movement.save(retried * (1.0 - clear), retried / DIE_SIDES, &after);
    movement.save(
        (1.0 - success) * (1.0 - works),
        (1.0 - works) / DIE_SIDES,
        &after,
    );
    movement.result
}

fn sequence_value(step: &SequenceStep, state: State, spent: Option<Choice<Outcome>>) -> Outcome {
    let retry = match spent {
        Some(ahead) => Some(Retry {
            works: CERTAIN,
            state: State {
                ahead,
                has_team: state.has_team,
            },
        }),
        None => state.has_team.then_some(Retry {
            works: step.works,
            state: State {
                has_team: false,
                ..state
            },
        }),
    };
    match step.roll.movement {
        Some(check) => movement_outcome(check, step, (state, retry)),
        None => rolled(
            step.roll,
            state.next(),
            retry.map(|retry| (retry.works, retry.state.next())),
        ),
    }
}

fn sequence_of(steps: &[SequenceStep], places: usize) -> Choice<Outcome> {
    let finished = Choice {
        team: FINISHED,
        alone: FINISHED,
    };
    let mut after = vec![finished; 1_usize << places];
    for step in steps.iter().rev() {
        let bit = step.place.map_or(0, |place| 1_usize << place);
        for mask in 0..1_usize << step.places_before {
            let ahead = after.get(mask).copied().unwrap_or(finished);
            let spent = after
                .get(mask | bit)
                .copied()
                .filter(|_| bit != 0 && mask & bit == 0);
            let value = |has_team| sequence_value(step, State { ahead, has_team }, spent);
            if let Some(held) = after.get_mut(mask) {
                *held = Choice {
                    team: value(true),
                    alone: value(false),
                };
            }
        }
    }
    after.first().copied().unwrap_or(finished)
}

fn route_sequence(rolls: &[RollTarget], rerolls: &Rerolls) -> Outcome {
    let uses = Uses::of(rolls, rerolls);
    let mut places_before = 0;
    let step = |roll| {
        let place = uses.place(roll, rerolls);
        let step = SequenceStep {
            roll,
            works: rerolls.works,
            place,
            places_before,
        };
        places_before = places_before.max(place.map_or(0, |place| place + 1));
        step
    };
    let steps: Vec<SequenceStep> = rolls.iter().map(step).collect();
    sequence_of(&steps, uses.count).with(rerolls.team)
}

#[must_use]
pub fn chain_outcome(rolls: &[RollTarget], rerolls: &Rerolls) -> Outcome {
    if rolls.iter().any(|roll| roll.movement.is_some()) {
        return route_sequence(rolls, rerolls);
    }
    Outcome {
        success: ordinary_chance(rolls, rerolls),
        held: IMPOSSIBLE,
    }
}

#[must_use]
pub fn chain(rolls: &[RollTarget], rerolls: &Rerolls) -> f64 {
    chain_outcome(rolls, rerolls).success
}

#[derive(Clone, Copy)]
pub struct Stage<'a> {
    pub player: &'a Player,
    pub rolls: &'a [RollTarget],
}

#[derive(Clone, Copy)]
pub struct Sequence<'a> {
    pub stages: &'a [Stage<'a>],
    pub team_reroll: bool,
}

#[must_use]
pub fn sequence_outcome(
    sequence: Sequence,
    is_available: impl Fn(&Player, Skill) -> bool,
) -> Outcome {
    let mut uses: Vec<(PlayerId, Skill)> = Vec::new();
    let mut steps: Vec<SequenceStep> = Vec::new();
    for Stage { player, rolls } in sequence.stages {
        let rerolls = rerolls_for(player, |skill| is_available(player, skill));
        for roll in *rolls {
            let places_before = uses.len();
            let place = reroll_skill(roll.kind)
                .filter(|_| rerolls.covers(roll))
                .map(|skill| {
                    uses.iter()
                        .position(|used| *used == (player.id, skill))
                        .unwrap_or_else(|| {
                            uses.push((player.id, skill));
                            places_before
                        })
                });
            steps.push(SequenceStep {
                roll,
                works: rerolls.works,
                place,
                places_before,
            });
        }
    }
    sequence_of(&steps, uses.len()).with(sequence.team_reroll)
}

#[must_use]
pub fn sequence_chance(sequence: Sequence) -> f64 {
    sequence_outcome(sequence, |_, _| true).success
}

#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct BlockOdds {
    pub strip: f64,
    pub knockdown: f64,
    pub attacker_down: f64,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct BlockDice {
    pub dice: usize,
    pub chooser: Chooser,
    pub reroll: f64,
    pub faces: BlockFaces,
}

#[must_use]
pub fn block_odds(block: &BlockDice) -> BlockOdds {
    let BlockDice {
        dice,
        chooser,
        reroll,
        faces,
    } = block;
    let PickedOdds {
        knockdown,
        strip,
        attacker_down,
        both,
    } = picked_face_odds(faces, *dice, *chooser);
    BlockOdds {
        strip: strip * (1.0 + reroll * attacker_down),
        knockdown: knockdown + reroll * (attacker_down * knockdown - both),
        attacker_down: attacker_down * (1.0 - reroll * (1.0 - attacker_down)),
    }
}
