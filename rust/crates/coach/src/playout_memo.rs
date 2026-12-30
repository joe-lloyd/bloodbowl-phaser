use alloc::{collections::BTreeMap, rc::Rc, vec::Vec};
use core::hash::{Hash, Hasher};

use domain::{commands::Command, game::Match, ids::TeamId};

use crate::retained_plan::{PlanKey, RetainedPlan};

const SPREAD: u64 = 0x9e37_79b9_7f4a_7c15;
const HALF_WORD: u32 = 32;
const WORD_BYTES: usize = 8;

struct Mixer(u64);

impl Mixer {
    const fn mix(&mut self, word: u64) {
        let mixed = (self.0 ^ word).wrapping_mul(SPREAD);
        self.0 = mixed ^ (mixed >> HALF_WORD);
    }
}

impl Hasher for Mixer {
    fn finish(&self) -> u64 {
        self.0
    }

    fn write(&mut self, bytes: &[u8]) {
        for part in bytes.chunks(WORD_BYTES) {
            let mut word = [0; WORD_BYTES];
            word.iter_mut()
                .zip(part)
                .for_each(|(held, byte)| *held = *byte);
            self.mix(u64::from_le_bytes(word));
        }
    }

    fn write_u8(&mut self, value: u8) {
        self.mix(u64::from(value));
    }

    fn write_u32(&mut self, value: u32) {
        self.mix(u64::from(value));
    }

    fn write_u64(&mut self, value: u64) {
        self.mix(value);
    }

    fn write_i8(&mut self, value: i8) {
        self.mix(u64::from(value.cast_unsigned()));
    }

    fn write_i32(&mut self, value: i32) {
        self.mix(u64::from(value.cast_unsigned()));
    }

    fn write_usize(&mut self, value: usize) {
        self.mix(u64::try_from(value).unwrap_or(0));
    }

    fn write_isize(&mut self, value: isize) {
        self.write_usize(value.cast_unsigned());
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub struct PositionKey(u64);

#[must_use]
pub fn position_key(m: &Match, plan: Option<PlanKey>) -> PositionKey {
    let mut mixer = Mixer(SPREAD);
    (m.phase, m.sub_phase, m.active_team, &m.turn, &m.turns).hash(&mut mixer);
    (
        &m.score,
        &m.points,
        m.weather,
        m.forecast,
        &m.balls,
        m.lost_ball,
    )
        .hash(&mut mixer);
    (
        &m.active,
        &m.turn_usage,
        &m.stalling,
        &m.serious_knockouts,
        &m.drive_effects,
    )
        .hash(&mut mixer);
    (
        &m.bribes,
        &m.weather_ready,
        &m.team_rerolls_used,
        &m.leader_rerolls,
    )
        .hash(&mut mixer);
    (
        &m.veteran_rerolls_used,
        &m.bribery_rerolls_used,
        &m.raised_dead,
    )
        .hash(&mut mixer);
    (&m.inducements, &m.match_inducements, &m.marks).hash(&mut mixer);
    for player in &m.players {
        player.now.hash(&mut mixer);
    }
    plan.hash(&mut mixer);
    PositionKey(mixer.finish())
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct StepId(usize);

#[derive(Clone)]
pub struct KnownStep {
    pub commands: Rc<[Command]>,
    pub plan: Option<RetainedPlan>,
    pub next: Option<StepId>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
struct MemoTurn {
    match_seed: i64,
    is_half2: bool,
    number: i32,
    team: Option<TeamId>,
}

#[derive(Default)]
pub struct TurnMemo {
    turn: Option<MemoTurn>,
    steps: Vec<KnownStep>,
    places: BTreeMap<PositionKey, StepId>,
}

impl TurnMemo {
    pub fn open(&mut self, m: &Match) {
        let turn = MemoTurn {
            match_seed: m.dice.initial(),
            is_half2: m.turn.is_half2,
            number: m.turn.number,
            team: m.turn.team,
        };
        if self.turn != Some(turn) {
            self.turn = Some(turn);
            self.steps.clear();
            self.places.clear();
        }
    }

    #[must_use]
    pub fn find(&self, key: PositionKey) -> Option<StepId> {
        self.places.get(&key).copied()
    }

    pub fn add(&mut self, step: KnownStep) -> StepId {
        self.steps.push(step);
        StepId(self.steps.len().saturating_sub(1))
    }

    pub fn place(&mut self, key: PositionKey, step: StepId) {
        self.places.insert(key, step);
    }

    #[must_use]
    pub fn step(&self, id: StepId) -> Option<&KnownStep> {
        self.steps.get(id.0)
    }

    pub fn link(&mut self, from: StepId, next: StepId) {
        if let Some(step) = self.steps.get_mut(from.0) {
            step.next = Some(next);
        }
    }
}
