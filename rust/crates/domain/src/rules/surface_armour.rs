use crate::{skill::Skill, variants::ArmourRules};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ArmourOccasion {
    KnockedDown,
    FailedDodgeOrRush,
    Foul,
}

#[must_use]
pub fn surface_armour_modifier(rules: &ArmourRules, occasion: ArmourOccasion) -> i32 {
    match occasion {
        ArmourOccasion::KnockedDown => rules.knocked_down_or_falls_over,
        ArmourOccasion::FailedDodgeOrRush => rules
            .failed_dodge_or_rush
            .unwrap_or(rules.knocked_down_or_falls_over),
        ArmourOccasion::Foul => rules.foul,
    }
}

pub fn surface_stacks_with(triggered: impl IntoIterator<Item = Skill>) -> bool {
    !triggered
        .into_iter()
        .any(|skill| matches!(skill, Skill::Claws | Skill::Chainsaw))
}
