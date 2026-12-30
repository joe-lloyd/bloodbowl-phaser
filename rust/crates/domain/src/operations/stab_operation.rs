use crate::{
    events::CasualtyCause,
    game::{Flow, Match},
    ids::PlayerId,
    kickoff::drive_effects::effective_av,
    operations::{
        armour_operation::{AnnounceArmourArgs, ArmourRoll, announce_armour, fold_armour_roll},
        knock_down::{SpecialArmourHit, settle_special_armour},
        special_action_target::{AdjacentTarget, Duel, PLAIN_TARGET, adjacent_target},
    },
    rolls::ArmourCheck,
    skill::Skill,
    skills::folds::{Involved, gather_participants},
};

pub(crate) struct UnmodifiedArmour {
    pub(crate) broken: bool,
    pub(crate) injury_modifier: i32,
}

pub(crate) fn unmodified_armour(
    m: &mut Match,
    victim: PlayerId,
    attacker: PlayerId,
) -> Flow<UnmodifiedArmour> {
    let dice_team = m.player(attacker)?.team;
    let caused_by = (victim != attacker).then_some(attacker);
    let hit = m.player(victim)?;
    let (name, armour) = (hit.card.name.clone(), effective_av(m, hit));
    let check = ArmourCheck {
        armour,
        player: Some(&name),
        team: Some(dice_team),
        modifier: 0,
        roll_type: None,
    };
    let total = m.roll_armour_check(check)?.1.total();
    let participants = gather_participants(
        m,
        Involved {
            actor: attacker,
            target: caused_by.map(|_| victim),
            others: &[],
        },
    );
    let roll = ArmourRoll {
        caused_by,
        cause: Some(CasualtyCause::Special),
        ..ArmourRoll::of(victim, total)
    };
    let ctx = fold_armour_roll(m, &participants, roll)?;
    let broken = ctx.broken;
    announce_armour(
        m,
        AnnounceArmourArgs {
            player: victim,
            roll: total,
            broken,
            roll_type: "Armor Check",
            dice_team,
        },
    )?;
    Ok(UnmodifiedArmour {
        broken,
        injury_modifier: ctx.injury_modifier,
    })
}

fn resolve(m: &mut Match, duel: Duel) -> Flow {
    let Duel { attacker, target } = duel;
    let UnmodifiedArmour {
        broken,
        injury_modifier,
    } = unmodified_armour(m, target, attacker)?;
    let hit = SpecialArmourHit {
        victim: target,
        caused_by: Some(attacker),
        broken,
        injury_modifier,
        announce_break: true,
    };
    settle_special_armour(m, hit).map(|_| ())
}

const RULES: AdjacentTarget = AdjacentTarget {
    skill: Skill::Stab,
    notice: Some("{attacker} stabs {target}!"),
    effect: "Stab: an unmodifiable Armour Roll against {target}",
    pause: 800,
    resolve,
    finish: Match::finish_stab_activation,
    ..PLAIN_TARGET
};

pub fn stab(m: &mut Match, op: Duel) -> Flow {
    adjacent_target(m, op, &RULES)
}
