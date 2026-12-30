use alloc::string::String;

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

pub(crate) struct Opening {
    pub(crate) skill: Skill,
    pub(crate) effect: String,
    pub(crate) notice: Option<String>,
}

impl Opening {
    pub(crate) const fn of(skill: Skill, effect: String) -> Self {
        Self { skill, effect, notice: None }
    }
}

#[derive(Clone, Copy)]
pub(crate) struct AdjacentTarget {
    pub(crate) not_adjacent: &'static str,
    pub(crate) opening: fn(&Player, &Player) -> Opening,
    pub(crate) resolve: fn(&mut Match, Duel) -> Flow,
    pub(crate) finish: fn(&mut Match, PlayerId) -> Flow,
}

impl AdjacentTarget {
    pub(crate) fn of(opening: fn(&Player, &Player) -> Opening, resolve: fn(&mut Match, Duel) -> Flow) -> Self {
        Self { not_adjacent: "Target must be adjacent!", opening, resolve, finish: Match::finish_activation }
    }
}

fn refusal(squares: (Square, Square), target: &Player, not_adjacent: &'static str) -> Option<&'static str> {
    if !target.is(Status::Active) {
        return Some("Target must be Standing!");
    }
    let (from, to) = squares;
    (!from.is_beside(to)).then_some(not_adjacent)
}

pub(crate) fn adjacent_target(m: &mut Match, duel: Duel, rules: AdjacentTarget) -> Flow {
    let (attacker, target) = (m.player(duel.attacker)?, m.player(duel.target)?);
    let Some(squares) = attacker.at.zip(target.at) else {
        return Ok(());
    };
    if let Some(refusal) = refusal(squares, target, rules.not_adjacent) {
        return m.emit(Event::Notification(refusal.into()));
    }
    let Opening { skill, effect, notice } = (rules.opening)(attacker, target);
    if let Some(notice) = notice {
        m.emit(Event::Notification(notice))?;
    }
    m.emit(Event::SkillTriggered(SkillTriggered::of(duel.attacker, skill, effect)))?;
    m.let_caller_finish()?;
    (rules.resolve)(m, duel)?;
    m.add(move |m| (rules.finish)(m, duel.attacker))
}
