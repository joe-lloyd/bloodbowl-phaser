use alloc::{string::String, vec::Vec};

use crate::{
    events::{Event, SkillTriggered},
    game::{Flow, Match},
    ids::PlayerId,
    skill::Skill,
    square::Square,
    state::{player::Player, words::Status},
};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Duel {
    pub attacker: PlayerId,
    pub target: PlayerId,
}

#[derive(Clone, Copy)]
pub(crate) struct AdjacentTarget {
    pub(crate) not_adjacent: &'static str,
    pub(crate) skill: Skill,
    pub(crate) notice: Option<&'static str>,
    pub(crate) effect: &'static str,
    pub(crate) pause: u32,
    pub(crate) resolve: fn(&mut Match, Duel) -> Flow,
    pub(crate) finish: fn(&mut Match, PlayerId) -> Flow,
}

pub(crate) const PLAIN_TARGET: AdjacentTarget = AdjacentTarget {
    not_adjacent: "Target must be adjacent!",
    skill: Skill::Stab,
    notice: None,
    effect: "",
    pause: 600,
    resolve: |_, _| Ok(()),
    finish: Match::finish_activation,
};

fn told(text: &str, attacker: &Player, target: &Player) -> String {
    text.replace("{attacker}", attacker.name())
        .replace("{target}", target.name())
}

fn refusal(
    squares: (Square, Square),
    target: &Player,
    not_adjacent: &'static str,
) -> Option<&'static str> {
    if !target.is(Status::Active) {
        return Some("Target must be Standing!");
    }
    let (from, to) = squares;
    (!from.is_beside(to)).then_some(not_adjacent)
}

pub(crate) fn adjacent_target(m: &mut Match, duel: Duel, rules: &AdjacentTarget) -> Flow {
    let (attacker, target) = (m.player(duel.attacker)?, m.player(duel.target)?);
    let Some(squares) = attacker.at.zip(target.at) else {
        return Ok(());
    };
    if let Some(refusal) = refusal(squares, target, rules.not_adjacent) {
        return m.emit(Event::Notification(refusal.into()));
    }
    let effect = told(rules.effect, attacker, target);
    let notice = rules.notice.map(|notice| told(notice, attacker, target));
    if let Some(notice) = notice {
        m.emit(Event::Notification(notice))?;
    }
    m.announce(Vec::from([SkillTriggered::of(
        duel.attacker,
        rules.skill,
        effect,
    )]))?;
    m.let_caller_finish()?;
    m.wait(rules.pause);
    (rules.resolve)(m, duel)?;
    let finish = rules.finish;
    m.add(move |m| finish(m, duel.attacker))
}
