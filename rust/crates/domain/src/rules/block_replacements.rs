use crate::{
    skill::Skill,
    square::Square,
    state::{
        player::Player,
        words::{Action, BlockReplacement, Status},
    },
};

#[must_use]
pub const fn block_replacement_skill(replacement: BlockReplacement) -> Skill {
    match replacement {
        BlockReplacement::Stab => Skill::Stab,
        BlockReplacement::Chainsaw => Skill::Chainsaw,
        BlockReplacement::BreatheFire => Skill::BreatheFire,
        BlockReplacement::Chomp => Skill::MonstrousMouth,
        BlockReplacement::Vomit => Skill::ProjectileVomit,
    }
}

#[must_use]
pub const fn block_replacement_label(replacement: BlockReplacement) -> &'static str {
    match replacement {
        BlockReplacement::Stab => "Stab",
        BlockReplacement::Chainsaw => "Chainsaw",
        BlockReplacement::BreatheFire => "Breathe Fire",
        BlockReplacement::Chomp => "Monstrous Mouth",
        BlockReplacement::Vomit => "Projectile Vomit",
    }
}

fn is_open_target(attacker: &Player, target: &Player) -> bool {
    target.is(Status::Active) && target.team != attacker.team
}

#[must_use]
pub fn is_legal_block_replacement_target(
    attacker: &Player,
    target: &Player,
    replacement: BlockReplacement,
) -> bool {
    attacker.is(Status::Active)
        && is_open_target(attacker, target)
        && attacker.has(block_replacement_skill(replacement))
        && attacker
            .at
            .zip(target.at)
            .is_some_and(|(from, to)| from.is_beside(to))
}

pub fn legal_block_replacement_targets<'a>(
    attacker: &'a Player,
    opponents: &'a [&'a Player],
    replacement: BlockReplacement,
) -> impl Iterator<Item = &'a Player> {
    opponents
        .iter()
        .copied()
        .filter(move |target| is_legal_block_replacement_target(attacker, target, replacement))
}

#[derive(Clone, Copy)]
pub struct HasReachableBlockReplacementTargetArgs<'a> {
    pub attacker: &'a Player,
    pub opponents: &'a [&'a Player],
    pub reachable: &'a [Square],
    pub replacement: BlockReplacement,
}

#[must_use]
pub fn has_reachable_block_replacement_target(
    args: HasReachableBlockReplacementTargetArgs,
) -> bool {
    let HasReachableBlockReplacementTargetArgs {
        attacker,
        opponents,
        reachable,
        replacement,
    } = args;
    let Some(here) = attacker
        .at
        .filter(|_| attacker.has(block_replacement_skill(replacement)))
    else {
        return false;
    };
    let can_end_beside =
        |at: Square| at.is_beside(here) || reachable.iter().any(|square| square.is_beside(at));
    opponents
        .iter()
        .any(|target| is_open_target(attacker, target) && target.at.is_some_and(can_end_beside))
}

#[must_use]
pub const fn direct_action(replacement: BlockReplacement) -> Action {
    match replacement {
        BlockReplacement::Stab => Action::Stab,
        BlockReplacement::Chainsaw => Action::Chainsaw,
        BlockReplacement::BreatheFire => Action::BreatheFire,
        BlockReplacement::Chomp => Action::Chomp,
        BlockReplacement::Vomit => Action::Vomit,
    }
}
