use alloc::{format, vec::Vec};

use super::{Hook, Rule, keywords::matches_keyword};
use crate::{
    events::SkillTriggered,
    game::{Flow, Match},
    ids::PlayerId,
    rolls::Check,
    skill::Skill,
    skills::contexts::{
        CatchContext, CatchOrigin, HandoffDeclaredContext, PassDeclaredContext, PassResultContext, PickupContext,
    },
    state::player::Player,
};

const DISTURBS_WITHIN: i32 = 3;

pub(crate) const PICKUP: Hook<PickupContext> = Hook(&[
    (Skill::BigHand, Rule::Reads(big_hand)),
    (Skill::ExtraArms, Rule::Reads(extra_arms_pickup)),
    (Skill::NoBall, Rule::Reads(no_ball_pickup)),
]);

pub(crate) const CATCH: Hook<CatchContext> = Hook(&[
    (Skill::ExtraArms, Rule::Reads(extra_arms_catch)),
    (Skill::NoBall, Rule::Reads(no_ball_catch)),
    (Skill::NervesOfSteel, Rule::Reads(nerves_of_steel_catch)),
    (Skill::DisturbingPresence, Rule::Reads(disturbing_presence_catch)),
    (Skill::DivingCatch, Rule::Reads(diving_catch)),
]);

pub(crate) const PASS_DECLARED: Hook<PassDeclaredContext> = Hook(&[
    (Skill::Accurate, Rule::Reads(accurate)),
    (Skill::Cannoneer, Rule::Reads(cannoneer)),
    (Skill::NervesOfSteel, Rule::Reads(nerves_of_steel_pass)),
    (Skill::DisturbingPresence, Rule::Reads(disturbing_presence_pass)),
    (Skill::Animosity, Rule::Acts(animosity_pass)),
    (Skill::CloudBurster, Rule::Reads(cloud_burster)),
    (Skill::HailMaryPass, Rule::Reads(hail_mary_pass)),
]);

pub(crate) const PASS_RESULT: Hook<PassResultContext> = Hook(&[(Skill::SafePass, Rule::Reads(safe_pass))]);

pub(crate) const HANDOFF_DECLARED: Hook<HandoffDeclaredContext> =
    Hook(&[(Skill::Animosity, Rule::Acts(animosity_handoff))]);

struct Roll<'a> {
    player: PlayerId,
    marking: i32,
    modifiers: &'a mut i32,
    triggers: &'a mut Vec<SkillTriggered>,
}

impl<'a> From<&'a mut CatchContext> for Roll<'a> {
    fn from(ctx: &'a mut CatchContext) -> Self {
        let CatchContext { player, marking, modifiers, triggers, .. } = ctx;
        Self { player: *player, marking: *marking, modifiers, triggers }
    }
}

impl<'a> From<&'a mut PickupContext> for Roll<'a> {
    fn from(ctx: &'a mut PickupContext) -> Self {
        let PickupContext { player, marking, modifiers, triggers, .. } = ctx;
        Self { player: *player, marking: *marking, modifiers, triggers }
    }
}

impl<'a> From<&'a mut PassDeclaredContext> for Roll<'a> {
    fn from(ctx: &'a mut PassDeclaredContext) -> Self {
        let PassDeclaredContext { player, marking, modifiers, triggers, .. } = ctx;
        Self { player: *player, marking: *marking, modifiers, triggers }
    }
}

fn big_hand(_: &Match, ctx: &mut PickupContext, holder: &Player) {
    let ignored = ctx.marking + (-ctx.weather).max(0);
    if holder.id == ctx.player && ignored != 0 {
        ctx.modifiers += ignored;
        let effect = format!("Big Hand: ignores {ignored} negative pick-up modifier(s)");
        ctx.triggers.push(SkillTriggered::of(holder.id, Skill::BigHand, effect));
    }
}

fn extra_arms(roll: &mut Roll, holder: &Player, what: &str) {
    if holder.id == roll.player {
        *roll.modifiers += 1;
        let effect = format!("Extra Arms: +1 to the {what}");
        roll.triggers.push(SkillTriggered::of(holder.id, Skill::ExtraArms, effect));
    }
}

fn extra_arms_pickup(_: &Match, ctx: &mut PickupContext, holder: &Player) {
    if ctx.agility_test {
        extra_arms(&mut ctx.into(), holder, "pick-up");
    }
}

fn extra_arms_catch(_: &Match, ctx: &mut CatchContext, holder: &Player) {
    extra_arms(&mut ctx.into(), holder, "catch");
}

fn no_ball(holder: &Player, what: &str) -> SkillTriggered {
    SkillTriggered::of(holder.id, Skill::NoBall, format!("No Ball: automatically fails the {what}"))
}

fn no_ball_pickup(_: &Match, ctx: &mut PickupContext, holder: &Player) {
    if holder.id == ctx.player {
        ctx.auto_fail = true;
        ctx.triggers.push(no_ball(holder, "pick-up"));
    }
}

fn no_ball_catch(_: &Match, ctx: &mut CatchContext, holder: &Player) {
    if holder.id == ctx.player {
        ctx.auto_fail = true;
        ctx.triggers.push(no_ball(holder, "catch"));
    }
}

fn nerves_of_steel(roll: &mut Roll, holder: &Player, what: &str) {
    if holder.id == roll.player && roll.marking != 0 {
        *roll.modifiers += roll.marking;
        let effect = format!("Nerves of Steel: ignores {} marking modifier(s) on the {what}", roll.marking);
        roll.triggers.push(SkillTriggered::of(holder.id, Skill::NervesOfSteel, effect));
    }
}

fn nerves_of_steel_catch(_: &Match, ctx: &mut CatchContext, holder: &Player) {
    nerves_of_steel(&mut ctx.into(), holder, "catch");
}

fn nerves_of_steel_pass(_: &Match, ctx: &mut PassDeclaredContext, holder: &Player) {
    nerves_of_steel(&mut ctx.into(), holder, "pass");
}

fn does_disturb(m: &Match, holder: &Player, target: PlayerId) -> bool {
    m.find(target).is_some_and(|target| {
        target.team != holder.team
            && holder.at.zip(target.at).is_some_and(|(there, here)| there.distance(here) <= DISTURBS_WITHIN)
    })
}

fn disturb(roll: &mut Roll, holder: &Player, test: &str) {
    *roll.modifiers -= 1;
    let effect = format!("Disturbing Presence: -1 to the {test}");
    roll.triggers.push(SkillTriggered::of(holder.id, Skill::DisturbingPresence, effect));
}

fn disturbing_presence_catch(m: &Match, ctx: &mut CatchContext, holder: &Player) {
    if does_disturb(m, holder, ctx.player) {
        disturb(&mut ctx.into(), holder, "catch");
    }
}

fn disturbing_presence_pass(m: &Match, ctx: &mut PassDeclaredContext, holder: &Player) {
    if does_disturb(m, holder, ctx.player) {
        disturb(&mut ctx.into(), holder, "Passing Ability Test");
    }
}

const fn origin_word(origin: Option<CatchOrigin>) -> &'static str {
    match origin {
        Some(CatchOrigin::Pass) => "pass",
        Some(CatchOrigin::Handoff) => "handoff",
        Some(CatchOrigin::ThrowIn) => "throw-in",
        Some(CatchOrigin::KickOff) => "kick-off",
        Some(CatchOrigin::Bounce) => "bounce",
        None => "landing",
    }
}

fn diving_catch(_: &Match, ctx: &mut CatchContext, holder: &Player) {
    if holder.id != ctx.player {
        return;
    }
    if ctx.diving_catch {
        let origin = origin_word(ctx.origin);
        let effect = format!("Diving Catch: attempts the {origin} ball from an adjacent square");
        ctx.triggers.push(SkillTriggered::of(holder.id, Skill::DivingCatch, effect));
    }
    if ctx.origin == Some(CatchOrigin::Pass) && ctx.is_pass_target {
        ctx.modifiers += 1;
        let effect = "Diving Catch: +1 to catch the Pass in the target square";
        ctx.triggers.push(SkillTriggered::of(holder.id, Skill::DivingCatch, effect));
    }
}

fn accurate(_: &Match, ctx: &mut PassDeclaredContext, holder: &Player) {
    if holder.id == ctx.player && ["Quick Pass", "Short Pass"].contains(&ctx.pass_type.as_str()) {
        ctx.modifiers += 1;
        let effect = format!("Accurate: +1 to the {}", ctx.pass_type);
        ctx.triggers.push(SkillTriggered::of(holder.id, Skill::Accurate, effect));
    }
}

fn cannoneer(_: &Match, ctx: &mut PassDeclaredContext, holder: &Player) {
    if holder.id == ctx.player && ["Long Pass", "Long Bomb"].contains(&ctx.pass_type.as_str()) {
        ctx.modifiers += 1;
        let effect = format!("Cannoneer: +1 to the {}", ctx.pass_type);
        ctx.triggers.push(SkillTriggered::of(holder.id, Skill::Cannoneer, effect));
    }
}

fn cloud_burster(_: &Match, ctx: &mut PassDeclaredContext, holder: &Player) {
    if holder.id == ctx.player {
        ctx.cloud_burster = true;
        let effect = "Cloud Burster: only Very Long Legs may Intercept";
        ctx.triggers.push(SkillTriggered::of(holder.id, Skill::CloudBurster, effect));
    }
}

fn hail_mary_pass(_: &Match, ctx: &mut PassDeclaredContext, holder: &Player) {
    if holder.id == ctx.player && ctx.hail_mary {
        ctx.suppress_interception = true;
        let effect = "Hail Mary Pass: Accurate → Inaccurate, cannot be Intercepted";
        ctx.triggers.push(SkillTriggered::of(holder.id, Skill::HailMaryPass, effect));
    }
}

#[derive(Clone, Copy)]
struct Giving {
    from: PlayerId,
    to: PlayerId,
    verb: &'static str,
}

fn animosity(m: &mut Match, giving: Giving) -> Flow<Option<SkillTriggered>> {
    let (giver, mate) = (m.player(giving.from)?, m.player(giving.to)?);
    if !matches_keyword(mate, giver.skills.parameter(Skill::Animosity)) {
        return Ok(None);
    }
    let effect = format!(
        "Animosity: refuses to {} {} — the activation ends",
        giving.verb,
        mate.name()
    );
    let name = giver.card.name.clone();
    let check = Check { reason: "Animosity", target: 2, modifier: 0, player: Some(&name), team: None };
    let is_willing = m.roll_skill_check(check)?.success;
    Ok((!is_willing).then(|| SkillTriggered::of(giving.from, Skill::Animosity, effect)))
}

fn animosity_pass(m: &mut Match, ctx: &mut PassDeclaredContext, holder: PlayerId) -> Flow {
    let Some(to) = ctx.target_player.filter(|_| holder == ctx.player && !ctx.refused) else {
        return Ok(());
    };
    if let Some(refusal) = animosity(m, Giving { from: holder, to, verb: "throw to" })? {
        ctx.refused = true;
        ctx.triggers.push(refusal);
    }
    Ok(())
}

fn animosity_handoff(m: &mut Match, ctx: &mut HandoffDeclaredContext, holder: PlayerId) -> Flow {
    if holder != ctx.player || ctx.refused {
        return Ok(());
    }
    if let Some(refusal) = animosity(m, Giving { from: holder, to: ctx.target_player, verb: "hand off to" })? {
        ctx.refused = true;
        ctx.triggers.push(refusal);
    }
    Ok(())
}

#[must_use]
pub fn safe_pass_holds(thrower: &Player, roll: i32) -> bool {
    thrower.has(Skill::SafePass) && roll == 1
}

fn safe_pass(_: &Match, ctx: &mut PassResultContext, holder: &Player) {
    if holder.id == ctx.player && ctx.fumbled && safe_pass_holds(holder, ctx.roll) {
        ctx.keep_ball = true;
        let effect = "Safe Pass: fumble cancelled, ball held, activation ends";
        ctx.triggers.push(SkillTriggered::of(holder.id, Skill::SafePass, effect));
    }
}
