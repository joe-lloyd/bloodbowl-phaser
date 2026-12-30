use alloc::{format, sync::Arc};

use super::{Hook, Rule, parameter::number_of};
use crate::skills::trigger::Telling as _;
use crate::{
    events::{CasualtyCause, SkillTriggered},
    game::{Flow, Match},
    ids::PlayerId,
    json::Json,
    rules::injury_tables::InjuryTableKind,
    skill::Skill,
    skills::contexts::{ArmourBreakContext, CasualtyContext, InjuryRollContext, MightyBlow},
    state::{player::Player, words::Stat},
};

const CASUALTY_SPP: i64 = 2;
const CHAINSAW_BITES: i32 = 3;
const CLAWS_CUT: i32 = 8;
const REGENERATES: i32 = 4;

pub(crate) const ARMOUR_BREAK: Hook<ArmourBreakContext> = Hook(&[
    (Skill::MightyBlow, Rule::Reads(mighty_blow)),
    (Skill::Claws, Rule::Reads(claws)),
    (Skill::IronHardSkin, Rule::Reads(iron_hard_skin)),
    (Skill::ArmBar, Rule::Reads(arm_bar)),
    (Skill::Chainsaw, Rule::Reads(chainsaw)),
    (Skill::LethalFlight, Rule::Reads(lethal_flight_armour)),
]);

pub(crate) const INJURY_ROLL: Hook<InjuryRollContext> = Hook(&[
    (Skill::ThickSkull, Rule::Reads(thick_skull)),
    (Skill::Stunty, Rule::Reads(stunty)),
]);

pub(crate) const CASUALTY: Hook<CasualtyContext> = Hook(&[
    (Skill::Regeneration, Rule::Acts(regeneration)),
    (Skill::ViolentInnovator, Rule::Reads(violent_innovator)),
    (Skill::LethalFlight, Rule::Acts(lethal_flight_casualty)),
]);

fn is_struck(ctx: &ArmourBreakContext, holder: PlayerId) -> bool {
    ctx.caused_by == Some(holder)
        && matches!(
            ctx.cause,
            Some(CasualtyCause::Block | CasualtyCause::LashOut)
        )
}

fn mighty_blow(_: &Match, ctx: &mut ArmourBreakContext, holder: &Player) {
    if is_struck(ctx, holder.id) {
        let bonus = number_of(holder, Skill::MightyBlow, 1).saturating_abs();
        ctx.mighty_blow = Some(MightyBlow {
            player: holder.id,
            bonus,
        });
    }
}

fn claws(_: &Match, ctx: &mut ArmourBreakContext, holder: &Player) {
    if is_struck(ctx, holder.id) && ctx.roll >= CLAWS_CUT && !ctx.broken {
        ctx.forced_break = true;
        ctx.triggers.tell(
            holder.id,
            Skill::Claws,
            format!("Claws: natural {} breaks armour regardless of AV", ctx.roll),
        );
    }
}

fn iron_hard_skin(_: &Match, ctx: &mut ArmourBreakContext, holder: &Player) {
    if holder.id != ctx.player {
        return;
    }
    ctx.modifiers_locked = true;
    if ctx.armour_modifier == 0 && !ctx.forced_break {
        return;
    }
    ctx.armour_modifier = 0;
    ctx.forced_break = false;
    ctx.triggers.tell(
        holder.id,
        Skill::IronHardSkin,
        "Iron Hard Skin: armour roll modifiers cancelled",
    );
}

fn does_one_more_break(m: &Match, ctx: &ArmourBreakContext) -> bool {
    let armour = m
        .find(ctx.player)
        .map_or(0, |player| player.stats.get(Stat::Av));
    !ctx.forced_break && ctx.roll + ctx.armour_modifier + 1 == armour
}

struct OneMore {
    skill: Skill,
    on_armour: &'static str,
    on_injury: &'static str,
}

const ARM_BAR: OneMore = OneMore {
    skill: Skill::ArmBar,
    on_armour: "Arm Bar: +1 to the armour roll",
    on_injury: "Arm Bar: +1 saved for the injury roll",
};

const LETHAL_FLIGHT: OneMore = OneMore {
    skill: Skill::LethalFlight,
    on_armour: "Lethal Flight: +1 to the crash Armour Roll",
    on_injury: "Lethal Flight: +1 saved for the crash Injury Roll",
};

fn add_one(m: &Match, ctx: &mut ArmourBreakContext, (holder, bonus): (PlayerId, &OneMore)) {
    let effect = if does_one_more_break(m, ctx) {
        ctx.armour_modifier += 1;
        bonus.on_armour
    } else {
        ctx.injury_modifier += 1;
        bonus.on_injury
    };
    ctx.triggers
        .push(SkillTriggered::of(holder, bonus.skill, effect));
}

fn arm_bar(m: &Match, ctx: &mut ArmourBreakContext, holder: &Player) {
    let did_hold = holder
        .at
        .zip(ctx.vacated_square)
        .is_some_and(|(at, left)| at.is_beside(left));
    if ctx.cause == Some(CasualtyCause::Dodge) && did_hold {
        add_one(m, ctx, (holder.id, &ARM_BAR));
    }
}

fn chainsaw(_: &Match, ctx: &mut ArmourBreakContext, holder: &Player) {
    if holder.id == ctx.player && ctx.knocked_down {
        ctx.armour_modifier += CHAINSAW_BITES;
        ctx.triggers.tell(
            holder.id,
            Skill::Chainsaw,
            "Chainsaw: +3 to the Armour Roll against the downed wielder",
        );
    }
}

#[derive(Clone, Copy)]
struct Crash {
    cause: Option<CasualtyCause>,
    caused_by: Option<PlayerId>,
    player: PlayerId,
}

fn credits_crash(m: &Match, crash: Crash, holder: &Player) -> bool {
    crash.cause == Some(CasualtyCause::LethalFlight)
        && crash.caused_by == Some(holder.id)
        && m.find(crash.player)
            .is_some_and(|victim| victim.team != holder.team)
        && holder.has(Skill::RightStuff)
}

fn lethal_flight_armour(m: &Match, ctx: &mut ArmourBreakContext, holder: &Player) {
    let crash = Crash {
        cause: ctx.cause,
        caused_by: ctx.caused_by,
        player: ctx.player,
    };
    if credits_crash(m, crash, holder) {
        add_one(m, ctx, (holder.id, &LETHAL_FLIGHT));
    }
}

fn earn_spp(player: &mut Player, earned: i64) {
    let held = if let Some(Json::Whole(held)) = player.rest.get("spp") {
        *held
    } else {
        0
    };
    Arc::make_mut(&mut player.rest).insert("spp".into(), Json::Whole(held.saturating_add(earned)));
}

fn lethal_flight_casualty(m: &mut Match, ctx: &mut CasualtyContext, holder: PlayerId) -> Flow {
    let crash = Crash {
        cause: ctx.cause,
        caused_by: ctx.caused_by,
        player: ctx.player,
    };
    if !credits_crash(m, crash, m.player(holder)?) {
        return Ok(());
    }
    earn_spp(m.player_mut(holder)?, CASUALTY_SPP);
    ctx.triggers.tell(
        holder,
        Skill::LethalFlight,
        format!("Lethal Flight: credited with the crash Casualty (+{CASUALTY_SPP} SPP)"),
    );
    Ok(())
}

fn thick_skull(_: &Match, ctx: &mut InjuryRollContext, holder: &Player) {
    if holder.id == ctx.player {
        let effect = "Thick Skull: the Knocked-out result is only Stunned";
        ctx.ko_downgrade = Some(SkillTriggered::of(holder.id, Skill::ThickSkull, effect));
    }
}

fn stunty(_: &Match, ctx: &mut InjuryRollContext, holder: &Player) {
    if holder.id == ctx.player {
        ctx.table = InjuryTableKind::Stunty;
        ctx.triggers.tell(
            holder.id,
            Skill::Stunty,
            "Stunty: rolls on the Stunty Injury Table",
        );
    }
}

fn regeneration(m: &mut Match, ctx: &mut CasualtyContext, holder: PlayerId) -> Flow {
    if holder != ctx.player {
        return Ok(());
    }
    let player = m.player(holder)?;
    let (reason, team) = (format!("Regeneration ({})", player.name()), player.team);
    let roll = m.roll_d6(&reason, Some(team))?;
    ctx.regeneration_roll = Some(roll);
    if roll >= REGENERATES {
        ctx.regenerated = true;
        ctx.triggers.tell(
            holder,
            Skill::Regeneration,
            format!("Regeneration: {roll} — the casualty is ignored"),
        );
    }
    Ok(())
}

fn violent_innovator(m: &Match, ctx: &mut CasualtyContext, holder: &Player) {
    let is_credited = ctx.cause == Some(CasualtyCause::Special)
        && ctx.caused_by == Some(holder.id)
        && m.find(ctx.player)
            .is_some_and(|victim| victim.team != holder.team);
    if is_credited {
        ctx.triggers.tell(
            holder.id,
            Skill::ViolentInnovator,
            "Violent Innovator: credited with the Casualty caused by the Special Action",
        );
    }
}
