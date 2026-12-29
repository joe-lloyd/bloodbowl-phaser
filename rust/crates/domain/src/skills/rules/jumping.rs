use alloc::{format, vec::Vec};

use super::{
    Hook, Rule,
    dodging::{Escape, diving_tackle, grip, has_fired},
};
use crate::{
    events::SkillTriggered,
    game::{Flow, Match},
    ids::PlayerId,
    kickoff::drive_effects::effective_ma,
    skill::Skill,
    skills::contexts::{DodgeResolvedContext, JumpDeclaredContext, RushDeclaredContext, StandUpRollContext},
    state::{player::Player, words::Status},
};

const SLOW_RISER_MA: i32 = 2;
const NORMAL_RUSHES: i32 = 2;

pub(crate) const RUSH_DECLARED: Hook<RushDeclaredContext> =
    Hook(&[(Skill::Sprint, Rule::Reads(sprint)), (Skill::Drunkard, Rule::Reads(drunkard))]);

pub(crate) const JUMP_DECLARED: Hook<JumpDeclaredContext> = Hook(&[
    (Skill::PrehensileTail, Rule::Reads(prehensile_tail)),
    (Skill::Tentacles, Rule::Acts(tentacles)),
    (Skill::Leap, Rule::Reads(leap)),
    (Skill::Pogo, Rule::Reads(pogo)),
    (Skill::VeryLongLegs, Rule::Reads(very_long_legs)),
]);

pub(crate) const JUMP_RESOLVED: Hook<DodgeResolvedContext> = Hook(&[(Skill::DivingTackle, Rule::Acts(diving_tackle))]);

pub(crate) const STAND_UP_ROLL: Hook<StandUpRollContext> = Hook(&[(Skill::TimmmBer, Rule::Reads(timmm_ber))]);

fn sprint(_: &Match, ctx: &mut RushDeclaredContext, holder: &Player) {
    if holder.id == ctx.player && ctx.rush > NORMAL_RUSHES {
        ctx.triggers.push(SkillTriggered::of(holder.id, Skill::Sprint, "Sprint: a third Rush"));
    }
}

fn drunkard(_: &Match, ctx: &mut RushDeclaredContext, holder: &Player) {
    if holder.id == ctx.player {
        ctx.modifiers -= 1;
        ctx.triggers.push(SkillTriggered::of(holder.id, Skill::Drunkard, "Drunkard: -1 to the Rush"));
    }
}

fn prehensile_tail(m: &Match, ctx: &mut JumpDeclaredContext, holder: &Player) {
    let is_rival = m.find(ctx.player).is_some_and(|jumper| jumper.team != holder.team);
    if is_rival && !has_fired(&ctx.triggers, Skill::PrehensileTail) {
        ctx.negative_modifier -= 1;
        let effect = "Prehensile Tail: -1 to the Jump";
        ctx.triggers.push(SkillTriggered::of(holder.id, Skill::PrehensileTail, effect));
    }
}

fn tentacles(m: &mut Match, ctx: &mut JumpDeclaredContext, holder: PlayerId) -> Flow {
    let JumpDeclaredContext { player, from, escape_cancelled, triggers, .. } = ctx;
    grip(m, &mut Escape { player: *player, from: *from, is_cancelled: escape_cancelled, triggers }, holder)
}

fn leap(_: &Match, ctx: &mut JumpDeclaredContext, holder: &Player) {
    if holder.id == ctx.player && ctx.negative_modifier < -1 {
        ctx.negative_modifier += 1;
        let effect = "Leap: negative Jump modifier reduced by 1 (min -1)";
        ctx.triggers.push(SkillTriggered::of(holder.id, Skill::Leap, effect));
    }
}

fn pogo(_: &Match, ctx: &mut JumpDeclaredContext, holder: &Player) {
    if holder.id == ctx.player && ctx.negative_modifier < 0 {
        ctx.negative_modifier = 0;
        let effect = "Pogo: ignores all negative Jump modifiers";
        ctx.triggers.push(SkillTriggered::of(holder.id, Skill::Pogo, effect));
    }
}

fn very_long_legs(_: &Match, ctx: &mut JumpDeclaredContext, holder: &Player) {
    if holder.id == ctx.player {
        ctx.bonus_modifier += 1;
        let effect = "Very Long Legs: +1 to the Jump Agility Test";
        ctx.triggers.push(SkillTriggered::of(holder.id, Skill::VeryLongLegs, effect));
    }
}

fn is_adjacent(one: &Player, other: &Player) -> bool {
    one.at.zip(other.at).is_some_and(|(here, there)| here.is_beside(there))
}

fn open_helpers(m: &Match, riser: &Player) -> i32 {
    let rivals: Vec<&Player> = m.opponents_of(riser.team).filter(|rival| rival.has_tackle_zone()).collect();
    let is_open = |mate: &Player| !rivals.iter().any(|rival| is_adjacent(rival, mate));
    m.teammates_of(riser.id)
        .filter(|mate| mate.is(Status::Active) && is_adjacent(mate, riser) && is_open(mate))
        .map(|_| 1)
        .sum()
}

fn timmm_ber(m: &Match, ctx: &mut StandUpRollContext, holder: &Player) {
    if holder.id != ctx.player || effective_ma(m, holder) > SLOW_RISER_MA {
        return;
    }
    let helpers = open_helpers(m, holder);
    if helpers == 0 {
        return;
    }
    ctx.modifiers += helpers;
    let plural = if helpers > 1 { "s" } else { "" };
    let effect = format!("Timmm-ber!: +{helpers} to stand up ({helpers} Open helper{plural})");
    ctx.triggers.push(SkillTriggered::of(holder.id, Skill::TimmmBer, effect));
}
