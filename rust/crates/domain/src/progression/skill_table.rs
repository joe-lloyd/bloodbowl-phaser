use alloc::{string::String, vec::Vec};

use crate::{skill::Skill, state::player::Player};

const SKILLS_PER_CATEGORY: usize = 12;

const CATEGORIES: [&str; 6] = [
    "Agility", "Devious", "General", "Mutation", "Passing", "Strength",
];

const INCOMPATIBLE_SKILLS: [(Skill, Skill); 3] = [
    (Skill::Frenzy, Skill::Grab),
    (Skill::Frenzy, Skill::HitAndRun),
    (Skill::Frenzy, Skill::MultipleBlock),
];

const SPECIAL_ACTION_TRAITS: &[Skill] = &[
    Skill::BallAndChain,
    Skill::Bombardier,
    Skill::BreatheFire,
    Skill::Chainsaw,
    Skill::HypnoticGaze,
    Skill::KickTeamMate,
    Skill::ProjectileVomit,
    Skill::Stab,
];

const THROWS_TEAM_MATES: &[Skill] = &[Skill::ThrowTeamMate, Skill::KickTeamMate];

const NEEDS_ONE_OF: [(Skill, &[Skill]); 5] = [
    (Skill::Bullseye, THROWS_TEAM_MATES),
    (Skill::LethalFlight, &[Skill::RightStuff]),
    (Skill::StrongArm, THROWS_TEAM_MATES),
    (Skill::Saboteur, &[Skill::SecretWeapon]),
    (Skill::ViolentInnovator, SPECIAL_ACTION_TRAITS),
];

fn listed_skills() -> impl Iterator<Item = (&'static str, &'static [Skill])> {
    CATEGORIES
        .into_iter()
        .zip(Skill::ALL.chunks(SKILLS_PER_CATEGORY))
}

#[must_use]
pub fn skill_roll_table(category: &str) -> &'static [Skill] {
    listed_skills()
        .find(|(name, _)| *name == category)
        .map_or(&[], |(_, skills)| skills)
}

#[must_use]
pub fn is_skill_legal(player: &Player, skill: Skill) -> bool {
    let has_foundation = NEEDS_ONE_OF
        .iter()
        .filter(|(needy, _)| *needy == skill)
        .all(|(_, needed)| needed.iter().any(|&needed| player.has(needed)));
    let is_compatible = INCOMPATIBLE_SKILLS.iter().all(|&(left, right)| {
        !(skill == left && player.has(right) || skill == right && player.has(left))
    });
    !player.has(skill) && has_foundation && is_compatible
}

#[must_use]
pub fn eligible_skills(player: &Player, categories: &[String]) -> Vec<Skill> {
    listed_skills()
        .filter(|(name, _)| categories.iter().any(|category| category == name))
        .flat_map(|(_, skills)| skills)
        .copied()
        .filter(|&skill| is_skill_legal(player, skill))
        .collect()
}
