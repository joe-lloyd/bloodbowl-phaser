use alloc::{format, sync::Arc};

use crate::{
    events::{SkillOutcome, SkillTriggered},
    game::{Flow, Match},
    ids::PlayerId,
    rolls::Check,
    skill::Skill,
    skills::rerolls::{WithRerollOfferArgs, with_reroll_offer},
    state::questions::RollKind,
};

const STEADY_TARGET: i32 = 6;

pub fn steady_footing_saves(m: &mut Match, player: PlayerId) -> Flow<bool> {
    let faller = m.player(player)?;
    if !faller.has(Skill::SteadyFooting) {
        return Ok(false);
    }
    let (card, team) = (Arc::clone(&faller.card), faller.team);
    let mut roll = |m: &mut Match| {
        m.roll_skill_check(Check {
            reason: "Steady Footing",
            target: STEADY_TARGET,
            modifier: 0,
            player: Some(&card.name),
            team: Some(team),
        })
    };
    let offer = WithRerollOfferArgs::of(player, RollKind::SteadyFooting, &mut roll);
    if !with_reroll_offer(
        m,
        WithRerollOfferArgs {
            roll_name: Some("Steady Footing"),
            ..offer
        },
    )?
    .success
    {
        return Ok(false);
    }
    let effect = format!("{} keeps their feet with Steady Footing", card.name);
    m.announce(alloc::vec![
        SkillTriggered::of(player, Skill::SteadyFooting, effect).ending(SkillOutcome::Passed)
    ])?;
    Ok(true)
}
