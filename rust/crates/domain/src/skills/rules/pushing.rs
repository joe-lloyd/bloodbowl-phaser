use alloc::format;

use super::{Hook, Rule};
use crate::skills::trigger::Telling as _;
use crate::{
    events::SkillTriggered,
    game::{Flow, Match},
    ids::PlayerId,
    skill::Skill,
    skills::{contexts::PushContext, skill_in_effect::has_skill_in_effect},
    state::{player::Player, questions::ReactionQuestion, words::AfterPush},
};

const SAFE_FROM_STRIP_BALL: [Skill; 2] = [Skill::SureHands, Skill::MonstrousMouth];

pub(crate) const PUSH: Hook<PushContext> = Hook(&[
    (Skill::StandFirm, Rule::Acts(stand_firm)),
    (Skill::Fend, Rule::Acts(fend)),
    (Skill::StripBall, Rule::Reads(strip_ball)),
    (Skill::Grab, Rule::Reads(grab)),
    (Skill::Juggernaut, Rule::Reads(juggernaut)),
    (Skill::Sidestep, Rule::Acts(sidestep)),
    (Skill::Taunt, Rule::Acts(taunt)),
    (Skill::EyeGouge, Rule::Reads(eye_gouge)),
]);

fn stand_firm(m: &mut Match, ctx: &mut PushContext, holder: PlayerId) -> Flow {
    if holder != ctx.pushed || ctx.refused || ctx.blocker_ignores_reactions {
        return Ok(());
    }
    let player = m.player(holder)?;
    let prompt = format!(
        "{} is being pushed back — use Stand Firm to stay put?",
        player.name()
    );
    if m.accepts(ReactionQuestion::of(player, Skill::StandFirm, prompt))? {
        ctx.refused = true;
        ctx.triggers.push(SkillTriggered::used(
            holder,
            Skill::StandFirm,
            "Stand Firm: refuses the push",
        ));
    }
    Ok(())
}

const fn is_follow_up_settled(ctx: &PushContext) -> bool {
    ctx.chain_push || ctx.refused || ctx.prevent_follow_up || ctx.force_follow_up
}

fn fend(m: &mut Match, ctx: &mut PushContext, holder: PlayerId) -> Flow {
    if holder != ctx.pushed || ctx.blocker_ignores_reactions || is_follow_up_settled(ctx) {
        return Ok(());
    }
    let player = m.player(holder)?;
    let prompt = format!(
        "{} is being pushed back — use Fend to stop the blocker following up?",
        player.name()
    );
    let question = ReactionQuestion {
        opponent: Some(ctx.attacker),
        ..ReactionQuestion::of(player, Skill::Fend, prompt)
    };
    if m.accepts(question)? {
        ctx.prevent_follow_up = true;
        ctx.triggers.push(SkillTriggered::used(
            holder,
            Skill::Fend,
            "Fend: the blocker may not follow up",
        ));
    }
    Ok(())
}

fn strip_ball(m: &Match, ctx: &mut PushContext, holder: &Player) {
    if holder.id != ctx.attacker || !ctx.pushed_has_ball {
        return;
    }
    let pushed = m.find(ctx.pushed);
    let is_guarded_by =
        |skill: &Skill| pushed.is_some_and(|player| has_skill_in_effect(player, *skill));
    if let Some(guard) = SAFE_FROM_STRIP_BALL.into_iter().find(is_guarded_by) {
        let effect = format!("{guard}: Strip Ball cannot be used against this player");
        ctx.triggers
            .push(SkillTriggered::used(ctx.pushed, guard, effect));
        return;
    }
    ctx.strip_ball = true;
    ctx.triggers.push(SkillTriggered::used(
        holder.id,
        Skill::StripBall,
        "Strip Ball: the carrier drops the ball where pushed",
    ));
}

fn grab(_: &Match, ctx: &mut PushContext, holder: &Player) {
    if holder.id == ctx.attacker && !ctx.is_blitz {
        ctx.grab_push = true;
        ctx.triggers.tell(
            holder.id,
            Skill::Grab,
            "Grab: pushes into any adjacent square",
        );
    }
}

fn juggernaut(_: &Match, ctx: &mut PushContext, holder: &Player) {
    if holder.id == ctx.attacker && ctx.is_blitz {
        ctx.blocker_ignores_reactions = true;
    }
}

fn may_sidestep(m: &Match, ctx: &PushContext, holder: PlayerId) -> bool {
    let is_grabbed = || {
        !ctx.chain_push
            && m.find(ctx.attacker)
                .is_some_and(|attacker| attacker.has(Skill::Grab))
    };
    holder == ctx.pushed
        && !ctx.refused
        && !ctx.side_step_push
        && ctx.side_step_choice
        && !is_grabbed()
}

fn sidestep(m: &mut Match, ctx: &mut PushContext, holder: PlayerId) -> Flow {
    if !may_sidestep(m, ctx, holder) {
        return Ok(());
    }
    let player = m.player(holder)?;
    let prompt = format!(
        "{} is being pushed back — use Sidestep to pick the square?",
        player.name()
    );
    if m.accepts(ReactionQuestion::of(player, Skill::Sidestep, prompt))? {
        ctx.side_step_push = true;
        ctx.triggers.push(SkillTriggered::used(
            holder,
            Skill::Sidestep,
            "Sidestep: the pushed player's coach picks the square",
        ));
    }
    Ok(())
}

fn taunt(m: &mut Match, ctx: &mut PushContext, holder: PlayerId) -> Flow {
    let has_frenzy = m.player(ctx.attacker)?.has(Skill::Frenzy);
    if holder != ctx.pushed || is_follow_up_settled(ctx) || has_frenzy {
        return Ok(());
    }
    let player = m.player(holder)?;
    let prompt = format!(
        "{} taunts the blocker — force them to follow up?",
        player.name()
    );
    let question = ReactionQuestion {
        opponent: Some(ctx.attacker),
        after_push: Some(if ctx.knock_down_defender {
            AfterPush::Down
        } else {
            AfterPush::Standing
        }),
        ..ReactionQuestion::of(player, Skill::Taunt, prompt)
    };
    if m.accepts(question)? {
        ctx.force_follow_up = true;
        ctx.triggers
            .tell(holder, Skill::Taunt, "Taunt: the blocker must follow up");
    }
    Ok(())
}

fn eye_gouge(_: &Match, ctx: &mut PushContext, holder: &Player) {
    if holder.id == ctx.attacker {
        ctx.eye_gouge = true;
    }
}
