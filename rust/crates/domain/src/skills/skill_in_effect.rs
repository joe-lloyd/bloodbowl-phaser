use crate::{
    skill::Skill,
    state::{
        player::Player,
        words::{ConditionKind, Status},
    },
};

const fn is_passive(skill: Skill) -> bool {
    matches!(
        skill,
        Skill::AnimalSavagery
            | Skill::Bloodlust
            | Skill::BoneHead
            | Skill::Claws
            | Skill::Decay
            | Skill::DisturbingPresence
            | Skill::Drunkard
            | Skill::FoulAppearance
            | Skill::Hatred
            | Skill::Insignificant
            | Skill::IronHardSkin
            | Skill::Leader
            | Skill::Loner
            | Skill::MyBall
            | Skill::NoBall
            | Skill::PlagueRidden
            | Skill::ReallyStupid
            | Skill::Regeneration
            | Skill::RightStuff
            | Skill::SecretWeapon
            | Skill::SquigRage
            | Skill::SquigRestraint
            | Skill::Stunty
            | Skill::TakeRoot
            | Skill::ThickSkull
            | Skill::TimmmBer
            | Skill::Titchy
            | Skill::UnchannelledFury
            | Skill::Unsteady
    )
}

const fn is_in_effect_while_down(skill: Skill) -> bool {
    matches!(skill, Skill::MightyBlow | Skill::LethalFlight)
}

#[must_use]
pub fn skill_in_effect(player: &Player, skill: Skill) -> bool {
    if is_passive(skill) || skill == Skill::Chainsaw {
        return true;
    }
    !player.has_condition(ConditionKind::Distracted)
        && (player.is(Status::Active) || is_in_effect_while_down(skill))
}

#[must_use]
pub fn has_skill_in_effect(player: &Player, skill: Skill) -> bool {
    player.has(skill) && skill_in_effect(player, skill)
}
