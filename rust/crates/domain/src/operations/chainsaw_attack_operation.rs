use alloc::format;

use crate::{
    events::{CasualtyCause, Event},
    game::{Flow, Match},
    kickoff::drive_effects::effective_av,
    operations::{
        armour_operation::{
            AnnounceArmourArgs, Armour, ArmourRoll, announce_armour, armour, armour_broken, fold_armour_roll,
        },
        knock_down::{SpecialArmourHit, bounce_if_ball_under, knock_down_player, settle_special_armour},
        special_action_target::{AdjacentTarget, Duel, Opening, adjacent_target},
    },
    rolls::{ArmourCheck, Check},
    skill::Skill,
    skills::folds::gather_participants,
    state::player::Player,
};

const KICKS_BACK_BELOW: i32 = 2;
const CHAINSAW_BONUS: i32 = 3;

fn opening(attacker: &Player, target: &Player) -> Opening {
    let (attacker, target) = (attacker.name(), target.name());
    Opening {
        notice: Some(format!("{attacker} revs the chainsaw at {target}!")),
        skill: Skill::Chainsaw,
        effect: format!("Chainsaw Attack against {target}"),
    }
}

fn resolve(m: &mut Match, duel: Duel) -> Flow {
    let name = m.player(duel.attacker)?.card.name.clone();
    let check = Check {
        reason: "Chainsaw Kick-back",
        target: KICKS_BACK_BELOW,
        modifier: 0,
        player: Some(&name),
        team: None,
    };
    if m.roll_skill_check(check)?.success { saw(m, duel) } else { kick_back(m, duel) }
}

fn kick_back(m: &mut Match, duel: Duel) -> Flow {
    let attacker = duel.attacker;
    m.emit(Event::Notification("KICK-BACK!".into()))?;
    knock_down_player(m, attacker)?;
    bounce_if_ball_under(m, attacker)?;
    m.add_next(move |m| armour(m, Armour::of(attacker)))?;
    m.trigger_turnover("Chainsaw Kick-back")
}

fn saw(m: &mut Match, duel: Duel) -> Flow {
    let Duel { attacker, target } = duel;
    let dice_team = m.player(attacker)?.team;
    let hit = m.player(target)?;
    let name = hit.card.name.clone();
    let check = ArmourCheck {
        armour: effective_av(m, hit),
        player: Some(&name),
        team: Some(dice_team),
        modifier: CHAINSAW_BONUS,
        roll_type: None,
    };
    let total = m.roll_armour_check(check)?.1.total();
    let participants = gather_participants(m, attacker, Some(target), &[]);
    let roll = ArmourRoll {
        caused_by: Some(attacker),
        cause: Some(CasualtyCause::Special),
        armour_modifier: CHAINSAW_BONUS,
        ..ArmourRoll::of(target, total)
    };
    let ctx = fold_armour_roll(m, &participants, roll)?;
    let broken = armour_broken(m, &ctx, total);
    let rolled = total.saturating_add(ctx.armour_modifier);
    announce_armour(
        m,
        AnnounceArmourArgs { player: target, roll: rolled, broken, roll_type: "Armor Check", dice_team },
    )?;
    let hit = SpecialArmourHit {
        victim: target,
        caused_by: Some(attacker),
        broken,
        injury_modifier: ctx.injury_modifier,
        announce_break: true,
    };
    settle_special_armour(m, hit).map(|_| ())
}

pub fn chainsaw_attack(m: &mut Match, op: Duel) -> Flow {
    let rules = AdjacentTarget {
        not_adjacent: "Target must be adjacent!",
        opening,
        resolve,
        finish: Match::finish_activation,
    };
    adjacent_target(m, op, rules)
}
