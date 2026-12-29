use alloc::format;

use crate::{
    events::Event,
    game::{Flow, Match},
    operations::{
        knock_down::{SpecialArmourHit, settle_special_armour},
        special_action_target::{AdjacentTarget, Duel, Opening, adjacent_target},
        stab_operation::{UnmodifiedArmour, unmodified_armour},
    },
    rolls::Check,
    skill::Skill,
    state::player::Player,
};

const HITS_ON: i32 = 2;

fn opening(_: &Player, target: &Player) -> Opening {
    Opening {
        notice: None,
        skill: Skill::ProjectileVomit,
        effect: format!("Projectile Vomit: aimed at {}", target.name()),
    }
}

fn resolve(m: &mut Match, duel: Duel) -> Flow {
    let Duel { attacker, target } = duel;
    let vomiter = m.player(attacker)?;
    let (name, team) = (vomiter.card.name.clone(), Some(vomiter.team));
    let check = Check { reason: "Projectile Vomit", target: HITS_ON, modifier: 0, player: Some(&name), team };
    let does_hit = m.roll_skill_check(check)?.success;
    let text = if does_hit {
        format!("{} is drenched!", m.player(target)?.name())
    } else {
        format!("{name} is covered in acidic bile!")
    };
    m.emit(Event::Notification(text))?;
    let victim = if does_hit { target } else { attacker };
    let UnmodifiedArmour { broken, injury_modifier } = unmodified_armour(m, victim, attacker)?;
    let caused_by = does_hit.then_some(attacker);
    let hit = SpecialArmourHit { victim, caused_by, broken, injury_modifier, announce_break: false };
    let is_knocked_down = settle_special_armour(m, hit)?;
    if is_knocked_down && !does_hit {
        return m.trigger_turnover("Knocked Down by their own bile");
    }
    Ok(())
}

pub fn projectile_vomit(m: &mut Match, op: Duel) -> Flow {
    let rules = AdjacentTarget {
        not_adjacent: "Target must be adjacent!",
        opening,
        resolve,
        finish: Match::finish_activation,
    };
    adjacent_target(m, op, rules)
}
