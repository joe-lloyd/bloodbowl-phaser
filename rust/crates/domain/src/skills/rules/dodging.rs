use alloc::{format, vec::Vec};

use super::{Hook, Rule};
use crate::{
    events::{SkillOutcome, SkillTriggered},
    game::{Flow, Match},
    ids::PlayerId,
    skill::Skill,
    skills::{
        contexts::{DodgeDeclaredContext, DodgeResolvedContext},
        reroll_arbiter::{consume_once, consume_use, once_available, uses_this_turn},
    },
    square::Square,
    state::{
        player::Player,
        questions::ReactionQuestion,
        words::{Stat, Status},
    },
};

const FOLLOWS_ON: i32 = 4;
const TACKLE_PENALTY: i32 = 2;

pub(crate) const DODGE_DECLARED: Hook<DodgeDeclaredContext> = Hook(&[
    (Skill::Tackle, Rule::Reads(tackle)),
    (Skill::TwoHeads, Rule::Reads(two_heads)),
    (Skill::BreakTackle, Rule::Acts(break_tackle)),
    (Skill::PrehensileTail, Rule::Reads(prehensile_tail)),
    (Skill::Titchy, Rule::Reads(titchy)),
    (Skill::Stunty, Rule::Reads(stunty)),
    (Skill::Tentacles, Rule::Acts(tentacles)),
]);

pub(crate) const DODGE_RESOLVED: Hook<DodgeResolvedContext> = Hook(&[(Skill::DivingTackle, Rule::Acts(diving_tackle))]);

pub(crate) const DODGE_SUCCEEDED: Hook<DodgeResolvedContext> = Hook(&[(Skill::Shadowing, Rule::Acts(shadowing))]);

pub(super) fn has_fired(triggers: &[SkillTriggered], skill: Skill) -> bool {
    triggers.iter().any(|trigger| trigger.skill == skill.word())
}

fn team_of(m: &Match, player: PlayerId) -> Option<crate::ids::TeamId> {
    m.find(player).map(|player| player.team)
}

fn is_rival_within_reach(m: &Match, ctx: &DodgeDeclaredContext, holder: &Player) -> bool {
    team_of(m, ctx.player) != Some(holder.team) && holder.at.is_some_and(|at| at.distance(ctx.from) <= 1)
}

pub(super) fn is_standing_rival_beside(holder: &Player, mover: &Player, square: Square) -> bool {
    holder.id != mover.id
        && holder.team != mover.team
        && holder.is(Status::Active)
        && holder.at.is_some_and(|at| at.is_beside(square))
}

fn tackle(m: &Match, ctx: &mut DodgeDeclaredContext, holder: &Player) {
    if !ctx.skill_reroll_allowed || !is_rival_within_reach(m, ctx, holder) {
        return;
    }
    ctx.skill_reroll_allowed = false;
    if m.find(ctx.player).is_some_and(|mover| mover.has(Skill::Dodge)) {
        let effect = "Tackle: denies the Dodge skill re-roll";
        ctx.triggers.push(SkillTriggered::of(holder.id, Skill::Tackle, effect));
    }
}

fn two_heads(_: &Match, ctx: &mut DodgeDeclaredContext, holder: &Player) {
    if holder.id == ctx.player {
        ctx.modifiers += 1;
        ctx.triggers.push(SkillTriggered::of(holder.id, Skill::TwoHeads, "Two Heads: +1 to the dodge"));
    }
}

#[must_use]
pub fn break_tackle_bonus(player: &Player) -> i32 {
    match player.stats.get(Stat::St) {
        _ if !player.has(Skill::BreakTackle) => 0,
        5.. => 3,
        4 => 1,
        ..=3 => 0,
    }
}

fn break_tackle(m: &mut Match, ctx: &mut DodgeDeclaredContext, holder: PlayerId) -> Flow {
    let player = m.player(holder)?;
    let (bonus, strength) = (break_tackle_bonus(player), player.stats.st);
    if holder != ctx.player || bonus == 0 || !once_available(m, holder, Skill::BreakTackle) {
        return Ok(());
    }
    consume_once(m, holder, Skill::BreakTackle)?;
    ctx.modifiers += bonus;
    let effect = format!("Break Tackle: +{bonus} to the dodge (ST {strength})");
    ctx.triggers.push(SkillTriggered::of(holder, Skill::BreakTackle, effect));
    Ok(())
}

fn prehensile_tail(m: &Match, ctx: &mut DodgeDeclaredContext, holder: &Player) {
    if is_rival_within_reach(m, ctx, holder) && !has_fired(&ctx.triggers, Skill::PrehensileTail) {
        ctx.modifiers -= 1;
        let effect = "Prehensile Tail: -1 to the dodge";
        ctx.triggers.push(SkillTriggered::of(holder.id, Skill::PrehensileTail, effect));
    }
}

fn titchy(m: &Match, ctx: &mut DodgeDeclaredContext, holder: &Player) {
    if holder.id == ctx.player {
        ctx.modifiers += 1;
        ctx.triggers.push(SkillTriggered::of(holder.id, Skill::Titchy, "Titchy: +1 to the dodge"));
        return;
    }
    let does_mark = m.find(ctx.player).is_some_and(|mover| is_standing_rival_beside(holder, mover, ctx.to));
    if !does_mark || ctx.marking_penalty >= 0 {
        return;
    }
    ctx.modifiers += 1;
    ctx.marking_penalty += 1;
    let effect = "Titchy: does not count as Marking the dodge";
    ctx.triggers.push(SkillTriggered::of(holder.id, Skill::Titchy, effect));
}

fn stunty(_: &Match, ctx: &mut DodgeDeclaredContext, holder: &Player) {
    if holder.id != ctx.player || ctx.marking_penalty >= 0 {
        return;
    }
    ctx.modifiers -= ctx.marking_penalty;
    ctx.marking_penalty = 0;
    let effect = "Stunty: ignores marking modifiers on the dodge";
    ctx.triggers.push(SkillTriggered::of(holder.id, Skill::Stunty, effect));
}

pub(super) struct Escape<'a> {
    pub(super) player: PlayerId,
    pub(super) from: Square,
    pub(super) is_cancelled: &'a mut bool,
    pub(super) triggers: &'a mut Vec<SkillTriggered>,
}

fn does_hold(roll: i32, gap: i32) -> bool {
    roll != 1 && (roll == 6 || roll + gap >= 6)
}

pub(super) fn grip(m: &mut Match, escape: &mut Escape, holder: PlayerId) -> Flow {
    let (gripper, mover) = (m.player(holder)?, m.player(escape.player)?);
    let may_grip = is_standing_rival_beside(gripper, mover, escape.from)
        && !*escape.is_cancelled
        && !has_fired(escape.triggers, Skill::Tentacles);
    if !may_grip {
        return Ok(());
    }
    let (name, team, mover_name) = (gripper.card.name.clone(), gripper.team, mover.card.name.clone());
    let gap = gripper.stats.get(Stat::St) - mover.stats.get(Stat::St);
    let prompt = format!("{name} may grip {mover_name} with Tentacles — try to hold them?");
    let question = ReactionQuestion::of(gripper, Skill::Tentacles, prompt);
    if !m.accepts(question)? {
        return Ok(());
    }
    let is_held = does_hold(m.roll_d6(&format!("Tentacles ({name})"), Some(team))?, gap);
    *escape.is_cancelled |= is_held;
    let effect = if is_held {
        format!("Tentacles: {mover_name} is held fast — their activation ends")
    } else {
        "Tentacles: fails to hold".into()
    };
    escape.triggers.push(SkillTriggered::of(holder, Skill::Tentacles, effect));
    Ok(())
}

fn tentacles(m: &mut Match, ctx: &mut DodgeDeclaredContext, holder: PlayerId) -> Flow {
    let DodgeDeclaredContext { player, from, escape_cancelled, triggers, .. } = ctx;
    grip(m, &mut Escape { player: *player, from: *from, is_cancelled: escape_cancelled, triggers }, holder)
}

const fn would_topple(ctx: &DodgeResolvedContext) -> bool {
    ctx.success && ctx.natural_roll != 6 && ctx.natural_roll + ctx.modifiers - TACKLE_PENALTY < ctx.target
}

pub(super) fn diving_tackle(m: &mut Match, ctx: &mut DodgeResolvedContext, holder: PlayerId) -> Flow {
    let (tackler, mover) = (m.player(holder)?, m.player(ctx.player)?);
    let may_dive = is_standing_rival_beside(tackler, mover, ctx.from) && ctx.prone_in_vacated.is_none();
    if !may_dive || !would_topple(ctx) {
        return Ok(());
    }
    let (name, mover_name) = (tackler.name(), mover.card.name.clone());
    let prompt = format!("{name} may Diving Tackle {mover_name} (-2, {name} drops Prone) — use it?");
    if !m.accepts(ReactionQuestion::of(tackler, Skill::DivingTackle, prompt))? {
        return Ok(());
    }
    ctx.modifiers -= TACKLE_PENALTY;
    ctx.success = false;
    ctx.prone_in_vacated = Some(holder);
    let effect = format!("Diving Tackle: -2 brings {mover_name} down");
    ctx.triggers.push(SkillTriggered::used(holder, Skill::DivingTackle, effect));
    Ok(())
}

fn may_shadow(m: &Match, ctx: &DodgeResolvedContext, holder: &Player) -> bool {
    m.find(ctx.player).is_some_and(|mover| is_standing_rival_beside(holder, mover, ctx.from))
        && ctx.follow_into.is_none()
        && !has_fired(&ctx.triggers, Skill::Shadowing)
        && uses_this_turn(m, holder.id, Skill::Shadowing) < holder.stats.get(Stat::Ma)
}

fn shadowing(m: &mut Match, ctx: &mut DodgeResolvedContext, holder: PlayerId) -> Flow {
    let (shadow, mover) = (m.player(holder)?, m.player(ctx.player)?);
    if !may_shadow(m, ctx, shadow) {
        return Ok(());
    }
    let (name, team, mover_name) = (shadow.card.name.clone(), shadow.team, mover.card.name.clone());
    let prompt = format!("{name} may Shadow {mover_name} (D6, 4+ follows) — use it?");
    let question = ReactionQuestion {
        opponent: Some(ctx.player),
        square: Some(ctx.to),
        ..ReactionQuestion::of(shadow, Skill::Shadowing, prompt)
    };
    if !m.accepts(question)? {
        return Ok(());
    }
    consume_use(m, holder, Skill::Shadowing)?;
    let does_follow = m.roll_d6(&format!("Shadowing ({name})"), Some(team))? >= FOLLOWS_ON;
    let trigger = if does_follow {
        ctx.follow_into = Some(holder);
        let effect = format!("Shadowing: follows {mover_name} into the vacated square");
        SkillTriggered::of(holder, Skill::Shadowing, effect).ending(SkillOutcome::Passed)
    } else {
        SkillTriggered::of(holder, Skill::Shadowing, "Shadowing: fails to follow").ending(SkillOutcome::Failed)
    };
    ctx.triggers.push(trigger);
    Ok(())
}
