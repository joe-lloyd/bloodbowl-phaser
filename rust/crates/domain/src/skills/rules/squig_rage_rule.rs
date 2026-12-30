use alloc::format;

use crate::{
    events::SkillTriggered,
    skill::Skill,
    skills::contexts::{ActivationDeclaredContext, ActivationGate, GateFailure},
    state::{player::Player, words::Status},
};

const RESTRAINT_REACH: i32 = 3;
const RAGE_TARGET: i32 = 3;

fn restraining_herder<'a>(player: &Player, teammates: &[&'a Player]) -> Option<&'a Player> {
    let square = player.at?;
    let is_near = |mate: &Player| {
        mate.at
            .is_some_and(|at| at.distance(square) <= RESTRAINT_REACH)
    };
    teammates.iter().copied().find(|mate| {
        mate.has(Skill::SquigRestraint)
            && mate.id != player.id
            && mate.is(Status::Active)
            && is_near(mate)
    })
}

#[must_use]
pub fn restrained_by_herder(player: &Player, teammates: &[&Player]) -> bool {
    restraining_herder(player, teammates).is_some()
}

pub(crate) fn squig_rage(ctx: &mut ActivationDeclaredContext) {
    let squig = ctx.player;
    let Some(herder) = restraining_herder(squig, ctx.teammates) else {
        ctx.gates.push(ActivationGate {
            skill: Skill::SquigRage,
            target: RAGE_TARGET,
            modifier: 0,
            on_fail: GateFailure::SquigRage,
        });
        return;
    };
    let effect = format!(
        "Squig Restraint: {} keeps {} from raging",
        herder.name(),
        squig.name()
    );
    ctx.triggers
        .push(SkillTriggered::of(herder.id, Skill::SquigRestraint, effect));
}
