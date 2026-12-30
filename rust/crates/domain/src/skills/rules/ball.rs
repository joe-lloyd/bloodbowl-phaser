use alloc::{format, vec::Vec};

use super::{Hook, Rule, keywords::matches_keyword};
use crate::skills::trigger::Telling as _;
use crate::{
    events::SkillTriggered,
    game::{Flow, Match},
    ids::PlayerId,
    rolls::Check,
    skill::Skill,
    skills::contexts::{
        CatchContext, CatchOrigin, HandoffDeclaredContext, PassDeclaredContext, PassResultContext,
        PickupContext,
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
    (
        Skill::DisturbingPresence,
        Rule::Reads(disturbing_presence_catch),
    ),
    (Skill::DivingCatch, Rule::Reads(diving_catch)),
]);

pub(crate) const PASS_DECLARED: Hook<PassDeclaredContext> = Hook(&[
    (Skill::Accurate, Rule::Reads(accurate)),
    (Skill::Cannoneer, Rule::Reads(cannoneer)),
    (Skill::NervesOfSteel, Rule::Reads(nerves_of_steel_pass)),
    (
        Skill::DisturbingPresence,
        Rule::Reads(disturbing_presence_pass),
    ),
    (Skill::Animosity, Rule::Acts(animosity_pass)),
    (Skill::CloudBurster, Rule::Reads(cloud_burster)),
    (Skill::HailMaryPass, Rule::Reads(hail_mary_pass)),
]);

pub(crate) const PASS_RESULT: Hook<PassResultContext> =
    Hook(&[(Skill::SafePass, Rule::Reads(safe_pass))]);

pub(crate) const HANDOFF_DECLARED: Hook<HandoffDeclaredContext> =
    Hook(&[(Skill::Animosity, Rule::Acts(animosity_handoff))]);

struct Roll<'a> {
    player: PlayerId,
    marking: i32,
    modifiers: &'a mut i32,
    triggers: &'a mut Vec<SkillTriggered>,
}

macro_rules! rolls_in {
    ($($context:ident),+) => { $(
        impl<'a> From<&'a mut $context> for Roll<'a> {
            fn from(ctx: &'a mut $context) -> Self {
                let $context { player, marking, modifiers, triggers, .. } = ctx;
                Self { player: *player, marking: *marking, modifiers, triggers }
            }
        }
    )+ };
}

rolls_in!(CatchContext, PickupContext, PassDeclaredContext);

fn big_hand(_: &Match, ctx: &mut PickupContext, holder: &Player) {
    let ignored = ctx.marking + (-ctx.weather).max(0);
    if holder.id == ctx.player && ignored != 0 {
        ctx.modifiers += ignored;
        ctx.triggers.tell(
            holder.id,
            Skill::BigHand,
            format!("Big Hand: ignores {ignored} negative pick-up modifier(s)"),
        );
    }
}

fn extra_arms(roll: &mut Roll, holder: &Player, what: &str) {
    if holder.id == roll.player {
        *roll.modifiers += 1;
        roll.triggers.tell(
            holder.id,
            Skill::ExtraArms,
            format!("Extra Arms: +1 to the {what}"),
        );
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

fn no_ball(roll: &mut Roll, holder: &Player, what: &str) -> bool {
    let does_fail = holder.id == roll.player;
    if does_fail {
        let effect = format!("No Ball: automatically fails the {what}");
        roll.triggers.tell(holder.id, Skill::NoBall, effect);
    }
    does_fail
}

fn no_ball_pickup(_: &Match, ctx: &mut PickupContext, holder: &Player) {
    ctx.auto_fail |= no_ball(&mut ctx.into(), holder, "pick-up");
}

fn no_ball_catch(_: &Match, ctx: &mut CatchContext, holder: &Player) {
    ctx.auto_fail |= no_ball(&mut ctx.into(), holder, "catch");
}

fn nerves_of_steel(roll: &mut Roll, holder: &Player, what: &str) {
    if holder.id == roll.player && roll.marking != 0 {
        *roll.modifiers += roll.marking;
        roll.triggers.tell(
            holder.id,
            Skill::NervesOfSteel,
            format!(
                "Nerves of Steel: ignores {} marking modifier(s) on the {what}",
                roll.marking
            ),
        );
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
            && holder
                .at
                .zip(target.at)
                .is_some_and(|(there, here)| there.distance(here) <= DISTURBS_WITHIN)
    })
}

fn disturb(roll: &mut Roll, holder: &Player, test: &str) {
    *roll.modifiers -= 1;
    roll.triggers.tell(
        holder.id,
        Skill::DisturbingPresence,
        format!("Disturbing Presence: -1 to the {test}"),
    );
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
        ctx.triggers.tell(
            holder.id,
            Skill::DivingCatch,
            format!("Diving Catch: attempts the {origin} ball from an adjacent square"),
        );
    }
    if ctx.origin == Some(CatchOrigin::Pass) && ctx.is_pass_target {
        ctx.modifiers += 1;
        ctx.triggers.tell(
            holder.id,
            Skill::DivingCatch,
            "Diving Catch: +1 to catch the Pass in the target square",
        );
    }
}

fn better_at(ctx: &mut PassDeclaredContext, holder: &Player, (skill, ranges): (Skill, [&str; 2])) {
    if holder.id == ctx.player && ranges.contains(&ctx.pass_type.as_str()) {
        ctx.modifiers += 1;
        ctx.triggers.tell(
            holder.id,
            skill,
            format!("{skill}: +1 to the {}", ctx.pass_type),
        );
    }
}

fn accurate(_: &Match, ctx: &mut PassDeclaredContext, holder: &Player) {
    better_at(ctx, holder, (Skill::Accurate, ["Quick Pass", "Short Pass"]));
}

fn cannoneer(_: &Match, ctx: &mut PassDeclaredContext, holder: &Player) {
    better_at(ctx, holder, (Skill::Cannoneer, ["Long Pass", "Long Bomb"]));
}

fn cloud_burster(_: &Match, ctx: &mut PassDeclaredContext, holder: &Player) {
    ctx.cloud_burster |= holder.id == ctx.player;
    if holder.id == ctx.player {
        ctx.triggers.tell(
            holder.id,
            Skill::CloudBurster,
            "Cloud Burster: only Very Long Legs may Intercept",
        );
    }
}

fn hail_mary_pass(_: &Match, ctx: &mut PassDeclaredContext, holder: &Player) {
    let does_heave = holder.id == ctx.player && ctx.hail_mary;
    ctx.suppress_interception |= does_heave;
    if does_heave {
        ctx.triggers.tell(
            holder.id,
            Skill::HailMaryPass,
            "Hail Mary Pass: Accurate → Inaccurate, cannot be Intercepted",
        );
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
    let check = Check {
        reason: "Animosity",
        target: 2,
        modifier: 0,
        player: Some(&name),
        team: None,
    };
    let is_willing = m.roll_skill_check(check)?.success;
    Ok((!is_willing).then(|| SkillTriggered::of(giving.from, Skill::Animosity, effect)))
}

fn animosity_pass(m: &mut Match, ctx: &mut PassDeclaredContext, holder: PlayerId) -> Flow {
    let Some(to) = ctx
        .target_player
        .filter(|_| holder == ctx.player && !ctx.refused)
    else {
        return Ok(());
    };
    if let Some(refusal) = animosity(
        m,
        Giving {
            from: holder,
            to,
            verb: "throw to",
        },
    )? {
        ctx.refused = true;
        ctx.triggers.push(refusal);
    }
    Ok(())
}

fn animosity_handoff(m: &mut Match, ctx: &mut HandoffDeclaredContext, holder: PlayerId) -> Flow {
    if holder != ctx.player || ctx.refused {
        return Ok(());
    }
    if let Some(refusal) = animosity(
        m,
        Giving {
            from: holder,
            to: ctx.target_player,
            verb: "hand off to",
        },
    )? {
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
        ctx.triggers.tell(
            holder.id,
            Skill::SafePass,
            "Safe Pass: fumble cancelled, ball held, activation ends",
        );
    }
}
