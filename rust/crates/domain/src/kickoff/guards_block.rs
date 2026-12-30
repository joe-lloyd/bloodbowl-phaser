use crate::{
    skill::Skill,
    state::{player::Player, questions::BlockDie, words::BlockFace},
};

const GUARD_STRENGTH: i32 = 3;

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub(crate) enum GuardOutcome {
    Safe,
    Pushed,
    Arrested,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum GuardChooser {
    Guards,
    Target,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) struct GuardDice {
    pub(crate) count: usize,
    pub(crate) chooser: GuardChooser,
}

pub(crate) fn guard_dice(target_strength: i32) -> GuardDice {
    if target_strength == GUARD_STRENGTH {
        return GuardDice {
            count: 1,
            chooser: GuardChooser::Guards,
        };
    }
    let high = GUARD_STRENGTH.max(target_strength);
    let low = GUARD_STRENGTH.min(target_strength);
    GuardDice {
        count: if high > low.saturating_mul(2) { 3 } else { 2 },
        chooser: if target_strength < GUARD_STRENGTH {
            GuardChooser::Guards
        } else {
            GuardChooser::Target
        },
    }
}

fn guard_outcome(face: BlockFace, target: &Player) -> GuardOutcome {
    match face {
        BlockFace::Skull => GuardOutcome::Safe,
        BlockFace::Push => GuardOutcome::Pushed,
        BlockFace::BothDown if target.has(Skill::Block) => GuardOutcome::Safe,
        BlockFace::PowDodge if target.has(Skill::Dodge) => GuardOutcome::Pushed,
        BlockFace::BothDown | BlockFace::PowDodge | BlockFace::Pow => GuardOutcome::Arrested,
    }
}

pub(crate) fn chosen_guard_outcome(
    faces: &[BlockDie],
    target: &Player,
    chooser: GuardChooser,
) -> GuardOutcome {
    let outcomes = faces.iter().map(|die| guard_outcome(die.0, target));
    let pick = match chooser {
        GuardChooser::Target => outcomes.min(),
        GuardChooser::Guards => outcomes.max(),
    };
    pick.unwrap_or(GuardOutcome::Safe)
}
