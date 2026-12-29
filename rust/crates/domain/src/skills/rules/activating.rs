use super::{parameter::number_of, squig_rage_rule::squig_rage};
use crate::{
    events::SkillTriggered,
    skill::Skill,
    skills::contexts::{ActionDeclaredContext, ActivationDeclaredContext, ActivationGate, GateFailure},
    state::{
        player::Player,
        words::{Action, Status},
    },
};

type ActivationRule = fn(&mut ActivationDeclaredContext);
type ActionRule = fn(&mut ActionDeclaredContext);

pub(crate) const ACTIVATION_DECLARED: &[(Skill, ActivationRule)] = &[
    (Skill::BoneHead, bone_head),
    (Skill::ReallyStupid, really_stupid),
    (Skill::UnchannelledFury, unchannelled_fury),
    (Skill::TakeRoot, take_root),
    (Skill::AnimalSavagery, animal_savagery),
    (Skill::SquigRage, squig_rage),
    (Skill::Bloodlust, bloodlust),
];

pub(crate) const ACTION_DECLARED: &[(Skill, ActionRule)] = &[(Skill::MyBall, my_ball), (Skill::Unsteady, unsteady)];

const fn does_fight(action: Action) -> bool {
    matches!(action, Action::Block | Action::Blitz)
}

const fn when_fighting(action: Action, bonus: i32) -> i32 {
    if does_fight(action) { bonus } else { 0 }
}

fn bone_head(ctx: &mut ActivationDeclaredContext) {
    ctx.gates.push(ActivationGate {
        skill: Skill::BoneHead,
        target: 2,
        modifier: 0,
        on_fail: GateFailure::Distracted,
    });
}

fn does_help(helper: &Player, stupid: &Player) -> bool {
    helper.at.zip(stupid.at).is_some_and(|(there, here)| there.distance(here) <= 1)
        && helper.has_tackle_zone()
        && !helper.has(Skill::ReallyStupid)
}

fn really_stupid(ctx: &mut ActivationDeclaredContext) {
    let has_helper = ctx.teammates.iter().any(|mate| does_help(mate, ctx.player));
    ctx.gates.push(ActivationGate {
        skill: Skill::ReallyStupid,
        target: 4,
        modifier: if has_helper { 2 } else { 0 },
        on_fail: GateFailure::Distracted,
    });
}

fn unchannelled_fury(ctx: &mut ActivationDeclaredContext) {
    ctx.gates.push(ActivationGate {
        skill: Skill::UnchannelledFury,
        target: 4,
        modifier: when_fighting(ctx.action, 2),
        on_fail: GateFailure::EndActivation,
    });
}

fn take_root(ctx: &mut ActivationDeclaredContext) {
    if ctx.player.is(Status::Active) {
        ctx.gates.push(ActivationGate {
            skill: Skill::TakeRoot,
            target: 2,
            modifier: 0,
            on_fail: GateFailure::Rooted,
        });
    }
}

fn animal_savagery(ctx: &mut ActivationDeclaredContext) {
    ctx.gates.push(ActivationGate {
        skill: Skill::AnimalSavagery,
        target: 4,
        modifier: when_fighting(ctx.action, 2),
        on_fail: GateFailure::LashOut,
    });
}

fn bloodlust(ctx: &mut ActivationDeclaredContext) {
    ctx.gates.push(ActivationGate {
        skill: Skill::Bloodlust,
        target: number_of(ctx.player, Skill::Bloodlust, 3),
        modifier: when_fighting(ctx.action, 1),
        on_fail: GateFailure::Bloodlust,
    });
}

fn my_ball(ctx: &mut ActionDeclaredContext) {
    let gives_up_ball = matches!(ctx.action, Action::Pass | Action::Handoff)
        || (ctx.action == Action::ThrowTeamMate && ctx.has_ball);
    if gives_up_ball {
        ctx.refused = true;
        let effect = "My Ball: will not willingly give up the ball";
        ctx.triggers.push(SkillTriggered::of(ctx.player.id, Skill::MyBall, effect));
    }
}

fn unsteady(ctx: &mut ActionDeclaredContext) {
    if ctx.action == Action::SecureBall {
        ctx.refused = true;
        let effect = "Unsteady: may not declare Secure the Ball Actions";
        ctx.triggers.push(SkillTriggered::of(ctx.player.id, Skill::Unsteady, effect));
    }
}
