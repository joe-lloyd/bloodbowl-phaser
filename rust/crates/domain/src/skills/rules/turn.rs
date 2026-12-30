use alloc::{format, vec::Vec};

use super::{Hook, Rule, parameter::number_of};
use crate::skills::trigger::Telling as _;
use crate::{
    events::{SkillOutcome, SkillTriggered},
    game::{Flow, Match},
    ids::PlayerId,
    rolls::Check,
    skill::Skill,
    skills::contexts::{TeamRerollGateContext, TurnEndingContext},
    state::{player::Player, words::Status},
};

const HELPS_WITHIN: i32 = 3;
const PICK_ME_UP_TARGET: i32 = 5;
const LONER_TARGET: i32 = 4;

pub(crate) const TURN_ENDING: Hook<TurnEndingContext> =
    Hook(&[(Skill::PickMeUp, Rule::Acts(pick_me_up))]);

pub(crate) const TEAM_REROLL_GATE: Hook<TeamRerollGateContext> =
    Hook(&[(Skill::Loner, Rule::Acts(loner))]);

fn mates_to_help(m: &Match, ctx: &TurnEndingContext, holder: &Player) -> Vec<PlayerId> {
    let is_near = |mate: &Player| {
        holder
            .at
            .zip(mate.at)
            .is_some_and(|(here, there)| here.distance(there) <= HELPS_WITHIN)
    };
    m.opponents_of(ctx.ending_team)
        .filter(|mate| {
            mate.id != holder.id && mate.is(Status::Prone) && !ctx.rolled_for.contains(&mate.id)
        })
        .filter(|mate| is_near(mate))
        .map(|mate| mate.id)
        .collect()
}

fn pick_me_up(m: &mut Match, ctx: &mut TurnEndingContext, holder: PlayerId) -> Flow {
    let player = m.player(holder)?;
    if !player.is(Status::Active) {
        return Ok(());
    }
    for mate in mates_to_help(m, ctx, player) {
        ctx.rolled_for.push(mate);
        let name = m.player(mate)?.card.name.clone();
        let check = Check {
            reason: "Pick-Me-Up",
            target: PICK_ME_UP_TARGET,
            modifier: 0,
            player: Some(&name),
            team: None,
        };
        if m.roll_skill_check(check)?.success {
            ctx.stand_up.push(mate);
            ctx.triggers.tell(
                holder,
                Skill::PickMeUp,
                format!("Pick-Me-Up: {name} stands up"),
            );
        }
    }
    Ok(())
}

#[must_use]
pub fn loner_target(player: &Player) -> Option<i32> {
    player
        .has(Skill::Loner)
        .then(|| number_of(player, Skill::Loner, LONER_TARGET))
}

fn loner(m: &mut Match, ctx: &mut TeamRerollGateContext, holder: PlayerId) -> Flow {
    let player = m.player(holder)?;
    let target = loner_target(player).unwrap_or(LONER_TARGET);
    let name = player.card.name.clone();
    let check = Check {
        reason: "Loner",
        target,
        modifier: 0,
        player: Some(&name),
        team: None,
    };
    if !m.roll_skill_check(check)?.success {
        ctx.allowed = false;
        let effect = format!("Loner ({target}+): the Team Re-roll is lost unspent");
        ctx.triggers
            .push(SkillTriggered::of(holder, Skill::Loner, effect).ending(SkillOutcome::Failed));
    }
    Ok(())
}
