use alloc::string::{String, ToString};

use crate::{
    game::{Flow, fault},
    skill::Skill,
    state::{
        inducements::{Inducement, PotionEffect},
        questions::ChoiceKind,
        words::Stat,
    },
};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Potion {
    Magic,
    Lesser,
    Superior,
}

impl Potion {
    pub const ALL: [Self; 3] = [Self::Magic, Self::Lesser, Self::Superior];

    const fn kind(self) -> (Inducement, ChoiceKind, &'static [PotionOutcome]) {
        match self {
            Self::Magic => (
                Inducement::MagicPotion,
                ChoiceKind::MagicPotion,
                &STREET_POTIONS,
            ),
            Self::Lesser => (
                Inducement::LesserMagicPotion,
                ChoiceKind::LesserMagicPotion,
                &LESSER_POTIONS,
            ),
            Self::Superior => (
                Inducement::SuperiorMagicPotion,
                ChoiceKind::SuperiorMagicPotion,
                &SUPERIOR_POTIONS,
            ),
        }
    }

    #[must_use]
    pub const fn inducement(self) -> Inducement {
        self.kind().0
    }

    #[must_use]
    pub const fn choice(self) -> ChoiceKind {
        self.kind().1
    }

    const fn table(self) -> &'static [PotionOutcome] {
        self.kind().2
    }
}

pub type StatChange = (Stat, i32);

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Extra {
    None,
    Effect(PotionEffect),
    Mutation,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct PotionBoost {
    pub name: &'static str,
    pub skills: &'static [Skill],
    pub stats: &'static [StatChange],
    pub extra: Extra,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum PotionOutcome {
    Boost(PotionBoost),
    Dies(&'static str),
    Casualty(&'static str),
    Nothing(&'static str),
    Superior(&'static str),
}

impl PotionOutcome {
    #[must_use]
    pub const fn name(self) -> &'static str {
        match self {
            Self::Boost(boost) => boost.name,
            Self::Dies(name)
            | Self::Casualty(name)
            | Self::Nothing(name)
            | Self::Superior(name) => name,
        }
    }
}

const fn boost(
    name: &'static str,
    skills: &'static [Skill],
    stats: &'static [StatChange],
) -> PotionOutcome {
    PotionOutcome::Boost(PotionBoost {
        name,
        skills,
        stats,
        extra: Extra::None,
    })
}

const fn with(outcome: PotionOutcome, extra: Extra) -> PotionOutcome {
    match outcome {
        PotionOutcome::Boost(boost) => PotionOutcome::Boost(PotionBoost { extra, ..boost }),
        PotionOutcome::Dies(_)
        | PotionOutcome::Casualty(_)
        | PotionOutcome::Nothing(_)
        | PotionOutcome::Superior(_) => outcome,
    }
}

const ACT_FIRST: Extra = Extra::Effect(PotionEffect::ActFirst);
const RAGE: &[Skill] = &[Skill::Frenzy, Skill::AnimalSavagery];

static STREET_POTIONS: [PotionOutcome; 8] = [
    PotionOutcome::Dies("Squig Pish"),
    PotionOutcome::Nothing("Tap Water"),
    boost(
        "Laudanum",
        &[Skill::ReallyStupid, Skill::ThickSkull],
        &[(Stat::Ag, 2)],
    ),
    boost("Dwarf Ale", &[Skill::BoneHead], &[(Stat::Ag, 1)]),
    boost("Healing Balm", &[], &[]),
    with(
        boost("Warpstone Tincture", &[Skill::Sprint, Skill::JumpUp], &[]),
        ACT_FIRST,
    ),
    with(
        boost("Orca-Cola", &[], &[]),
        Extra::Effect(PotionEffect::OrcaCola),
    ),
    with(
        boost("Fungus Beer", RAGE, &[(Stat::St, 2)]),
        Extra::Effect(PotionEffect::FungusBeer),
    ),
];

static LESSER_POTIONS: [PotionOutcome; 8] = [
    PotionOutcome::Casualty("Manticore Venom"),
    PotionOutcome::Nothing("Fresh Water"),
    boost(
        "Blood and Bootlaces IPA",
        &[Skill::BoneHead],
        &[(Stat::Ag, 1)],
    ),
    boost("Healing Bairn", &[], &[]),
    boost("Fungus Broth", &[Skill::ProjectileVomit], &[]),
    with(
        boost("Warpstone Whiskey", &[Skill::JumpUp, Skill::Leap], &[]),
        ACT_FIRST,
    ),
    boost("Bugman's XXXXXX", &[Skill::Pro], &[]),
    PotionOutcome::Superior("A Superior draught"),
];

static SUPERIOR_POTIONS: [PotionOutcome; 8] = [
    with(
        boost("Potion of Endurance", &[], &[(Stat::Av, 1)]),
        Extra::Effect(PotionEffect::Endurance),
    ),
    with(boost("Potion of Mutation", &[], &[]), Extra::Mutation),
    boost("Potion of Accuracy", &[], &[(Stat::Pa, -1)]),
    boost(
        "Potion of Intelligence",
        &[Skill::Leader, Skill::Sidestep],
        &[],
    ),
    boost("Potion of Grace", &[Skill::SureFeet], &[(Stat::Ag, -1)]),
    boost("Potion of Speed", &[Skill::Sprint], &[(Stat::Ma, 1)]),
    boost("Potion of Strength", &[Skill::StandFirm], &[(Stat::St, 1)]),
    boost("Potion of Rage", RAGE, &[(Stat::St, 2)]),
];

pub fn potion_outcome(potion: Potion, roll: i32) -> Flow<PotionOutcome> {
    let place = usize::try_from(roll.clamp(1, 8).saturating_sub(1)).unwrap_or(0);
    let outcome = potion.table().get(place).copied();
    outcome.map_or_else(
        || {
            fault(
                String::from("No ")
                    + potion.inducement().word()
                    + " result for "
                    + &roll.to_string(),
            )
        },
        Ok,
    )
}
