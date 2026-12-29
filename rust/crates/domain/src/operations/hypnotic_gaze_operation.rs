use alloc::format;

use crate::{
    events::{Event, SkillOutcome, SkillTriggered},
    game::{Flow, Match},
    operations::special_action_target::{AdjacentTarget, Duel, Opening, adjacent_target},
    rolls::Check,
    skill::Skill,
    skills::rerolls::{WithRerollOfferArgs, with_reroll_offer},
    state::{player::Player, questions::RollKind, words::ConditionKind},
};

const GAZES_ON: i32 = 3;

fn opening(_: &Player, target: &Player) -> Opening {
    Opening {
        notice: None,
        skill: Skill::HypnoticGaze,
        effect: format!("Hypnotic Gaze: locking eyes with {}", target.name()),
    }
}

fn resolve(m: &mut Match, duel: Duel) -> Flow {
    let Duel { attacker, target } = duel;
    let gazer = m.player(attacker)?;
    let (name, team) = (gazer.card.name.clone(), Some(gazer.team));
    let target_name = m.player(target)?.card.name.clone();
    let mut roll = |m: &mut Match| {
        m.roll_skill_check(Check { reason: "Hypnotic Gaze", target: GAZES_ON, modifier: 0, player: Some(&name), team })
    };
    if !with_reroll_offer(m, WithRerollOfferArgs::of(attacker, RollKind::Gaze, &mut roll))?.success {
        return m.emit(Event::Notification(format!("{target_name} shakes it off.")));
    }
    m.player_mut(target)?.add_condition(ConditionKind::Distracted, None);
    let effect = format!("Hypnotic Gaze: {target_name} is Distracted");
    let trigger = SkillTriggered::of(attacker, Skill::HypnoticGaze, effect).ending(SkillOutcome::Passed);
    m.emit(Event::SkillTriggered(trigger))?;
    m.emit_status(target)?;
    m.emit(Event::Notification(format!("{target_name} stares blankly...")))
}

pub fn hypnotic_gaze(m: &mut Match, op: Duel) -> Flow {
    let rules = AdjacentTarget {
        not_adjacent: "Target must be adjacent!",
        opening,
        resolve,
        finish: Match::finish_activation,
    };
    adjacent_target(m, op, rules)
}
