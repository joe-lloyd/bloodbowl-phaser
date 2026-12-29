use alloc::format;

use crate::{
    events::{Event, SkillTriggered},
    game::{Flow, Match},
    operations::special_action_target::{AdjacentTarget, Duel, Opening, adjacent_target},
    rolls::Check,
    skill::Skill,
    state::{player::Player, words::ConditionKind},
};

const BITES_ON: i32 = 3;

fn opening(attacker: &Player, target: &Player) -> Opening {
    Opening {
        notice: None,
        skill: Skill::MonstrousMouth,
        effect: format!("Chomp: {} bites at {}", attacker.name(), target.name()),
    }
}

fn resolve(m: &mut Match, duel: Duel) -> Flow {
    let Duel { attacker, target } = duel;
    let chomper = m.player(attacker)?;
    let (name, team) = (chomper.card.name.clone(), Some(chomper.team));
    let check = Check { reason: "Chomp", target: BITES_ON, modifier: 0, player: Some(&name), team };
    if !m.roll_skill_check(check)?.success {
        return m.emit(Event::Notification("The bite misses.".into()));
    }
    let bitten = m.player_mut(target)?;
    bitten.add_condition(ConditionKind::Chomped, Some(attacker));
    let bitten_name = bitten.card.name.clone();
    let effect = format!("Chomp: {bitten_name} is Chomped — pinned while Marked");
    m.emit(Event::SkillTriggered(SkillTriggered::of(attacker, Skill::MonstrousMouth, effect)))?;
    m.emit_status(target)?;
    m.emit(Event::Notification(format!("{bitten_name} is caught in the monstrous maw!")))
}

pub fn chomp(m: &mut Match, op: Duel) -> Flow {
    let rules = AdjacentTarget {
        not_adjacent: "Target must be Marked by the chomper!",
        opening,
        resolve,
        finish: Match::finish_activation,
    };
    adjacent_target(m, op, rules)
}
