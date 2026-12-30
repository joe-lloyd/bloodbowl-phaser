use alloc::{format, vec::Vec};
use core::borrow::Borrow;

use crate::{
    events::SkillTriggered,
    ids::{PlayerId, TeamId},
    skill::Skill,
    skills::skill_in_effect::has_skill_in_effect,
    state::{player::Player, questions::AssistAction, words::ConditionKind},
};

#[derive(Clone, Copy)]
pub struct AssistQuestion<'a, P = &'a Player> {
    pub assister: &'a Player,
    pub opponent: &'a Player,
    pub involved: &'a [PlayerId],
    pub all_players: &'a [P],
    pub action: AssistAction,
    pub active_team: Option<TeamId>,
}

fn is_adjacent(one: &Player, other: &Player) -> bool {
    one.at
        .zip(other.at)
        .is_some_and(|(here, there)| here.is_beside(there))
}

const fn helping_skill(action: AssistAction) -> Skill {
    if matches!(action, AssistAction::Block) {
        Skill::Guard
    } else {
        Skill::PutTheBootIn
    }
}

fn can_lend(assister: &Player) -> bool {
    assister.has_tackle_zone() && !assister.has_condition(ConditionKind::EyeGouged)
}

fn markers<'a, P: Borrow<Player>>(
    question: &AssistQuestion<'a, P>,
) -> impl Iterator<Item = &'a Player> {
    let AssistQuestion {
        assister,
        involved,
        all_players,
        ..
    } = *question;
    all_players.iter().map(Borrow::borrow).filter(move |enemy| {
        enemy.team != assister.team
            && is_adjacent(assister, enemy)
            && enemy.has_tackle_zone()
            && !involved.contains(&enemy.id)
    })
}

fn stopper<'a, P: Borrow<Player>>(question: &AssistQuestion<'a, P>) -> Option<&'a Player> {
    let active = question.active_team?;
    markers(question)
        .find(|marker| marker.team != active && has_skill_in_effect(marker, Skill::Defensive))
}

#[must_use]
pub fn lends_assist_beside<P: Borrow<Player>>(question: &AssistQuestion<P>) -> bool {
    if !can_lend(question.assister) {
        return false;
    }
    markers(question).next().is_none()
        || (has_skill_in_effect(question.assister, helping_skill(question.action))
            && stopper(question).is_none())
}

#[must_use]
pub fn lends_assist<P: Borrow<Player>>(question: &AssistQuestion<P>) -> bool {
    is_adjacent(question.assister, question.opponent) && lends_assist_beside(question)
}

fn triggers<P: Borrow<Player>>(question: &AssistQuestion<P>) -> Vec<SkillTriggered> {
    let AssistQuestion {
        assister, action, ..
    } = *question;
    let skill = helping_skill(action);
    let does_help = can_lend(assister)
        && has_skill_in_effect(assister, skill)
        && markers(question).next().is_some();
    if !does_help {
        return Vec::new();
    }
    let stop = stopper(question).map(|marker| {
        let effect = format!("Defensive: cancels {}'s Guard", assister.name());
        SkillTriggered::of(marker.id, Skill::Defensive, effect)
    });
    let help = match action {
        AssistAction::Block if stop.is_some() => None,
        AssistAction::Block => Some("Guard: assists despite being marked"),
        AssistAction::Foul => Some("Put the Boot In: assists a Foul despite being marked"),
    };
    help.map(|effect| SkillTriggered::of(assister.id, skill, effect))
        .into_iter()
        .chain(stop)
        .collect()
}

#[derive(Clone, Copy)]
pub struct GetValidAssistsArgs<'a, P = &'a Player> {
    pub subject: &'a Player,
    pub opponent: &'a Player,
    pub all_players: &'a [P],
    pub action: AssistAction,
    pub active_team: Option<TeamId>,
}

fn helpers<'a, P: Borrow<Player>>(
    side: &GetValidAssistsArgs<'a, P>,
) -> impl Iterator<Item = &'a Player> + use<'a, P> {
    let GetValidAssistsArgs {
        subject,
        opponent,
        all_players,
        ..
    } = *side;
    let does_stand_by = move |mate: &&Player| {
        mate.team == subject.team && mate.id != subject.id && is_adjacent(mate, opponent)
    };
    all_players.iter().map(Borrow::borrow).filter(does_stand_by)
}

const fn question_of<'a, P>(
    side: &GetValidAssistsArgs<'a, P>,
    assister: &'a Player,
) -> AssistQuestion<'a, P> {
    AssistQuestion {
        assister,
        opponent: side.opponent,
        involved: core::slice::from_ref(&side.opponent.id),
        all_players: side.all_players,
        action: side.action,
        active_team: side.active_team,
    }
}

pub fn get_valid_assists<P: Borrow<Player>>(
    side: GetValidAssistsArgs<'_, P>,
) -> impl Iterator<Item = &Player> {
    helpers(&side).filter(move |mate| lends_assist_beside(&question_of(&side, mate)))
}

#[derive(Clone, Copy)]
pub struct AssistContact<'a> {
    pub attacker: &'a Player,
    pub defender: &'a Player,
    pub all_players: &'a [&'a Player],
    pub action: AssistAction,
    pub active_team: Option<TeamId>,
}

#[must_use]
pub fn contact_assist_triggers(contact: AssistContact) -> Vec<SkillTriggered> {
    let AssistContact {
        attacker,
        defender,
        all_players,
        action,
        active_team,
    } = contact;
    [(attacker, defender), (defender, attacker)]
        .into_iter()
        .map(|(subject, opponent)| GetValidAssistsArgs {
            subject,
            opponent,
            all_players,
            action,
            active_team,
        })
        .flat_map(|side| helpers(&side).flat_map(move |mate| triggers(&question_of(&side, mate))))
        .collect()
}
