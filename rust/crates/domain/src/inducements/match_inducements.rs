use alloc::{borrow::Cow, format, string::String, sync::Arc, vec::Vec};

use crate::{
    game::{Flow, Match, fault},
    ids::{PlayerId, TeamId},
    inducements::souvenir_modifiers::{SouvenirRoll, souvenir_modifier},
    rules::{
        marking::marking_players,
        pitch_squares::is_on_pitch,
        turn_spend::{Declaration, may_spend},
        weather::weather_effects,
    },
    skill::{Known, Skill, Skills},
    square::Square,
    state::{
        inducements::{Frog, Grant, MatchInducements, Measure, Prayer, SkillGrant, StatGrant},
        player::{Player, Stats},
        questions::{
            Answer, ChoiceKind, InducementAnswer, InducementQuestion, Question, ReactionQuestion,
            Spell,
        },
        turn::Spend,
        words::{ConditionKind, Status},
    },
    variants::Format,
};

const FROG_STATS: Stats = Stats {
    ma: 5,
    st: 1,
    ag: 2,
    pa: 0,
    av: 5,
};
const FROG_SKILLS: [Skill; 6] = [
    Skill::Dodge,
    Skill::Leap,
    Skill::NoBall,
    Skill::Stunty,
    Skill::Titchy,
    Skill::VeryLongLegs,
];
pub(super) const MOST_ARMOUR: i8 = 11;
pub(super) const MOST_STRENGTH: i8 = 8;
pub(super) const BEST_AGILITY: i8 = 1;
const D16: usize = 16;

pub fn get_match_inducements(m: &mut Match) -> &mut MatchInducements {
    m.match_inducements.get_or_insert_default()
}

pub(super) fn prayers(m: &Match) -> impl Iterator<Item = (TeamId, &Vec<Prayer>)> {
    m.match_inducements
        .iter()
        .flat_map(|held| held.prayers.iter())
}

#[must_use]
pub fn prayer_in_play(m: &Match, prayer: Prayer) -> bool {
    prayers(m).any(|(_, held)| held.contains(&prayer))
}

fn rivals_prayed_for(m: &Match, team: TeamId, prayer: Prayer) -> bool {
    prayers(m).any(|(holder, held)| holder != team && held.contains(&prayer))
}

#[must_use]
pub fn holds_measure(m: &Match, team: TeamId, measure: Measure) -> bool {
    let held = m
        .match_inducements
        .as_ref()
        .and_then(|held| held.measures.get(team));
    held.is_some_and(|held| {
        held.iter()
            .any(|entry| entry.measure == measure && !entry.used)
    })
}

pub fn spend_measure(m: &mut Match, team: TeamId, measure: Measure) -> Flow<bool> {
    let held = m
        .match_inducements
        .as_mut()
        .and_then(|held| held.measures.get_mut(team));
    let entry = held
        .into_iter()
        .flatten()
        .find(|entry| entry.measure == measure && !entry.used);
    let Some(entry) = entry else {
        return Ok(false);
    };
    entry.used = true;
    Ok(true)
}

#[must_use]
pub fn spend_for(m: &Match, team: TeamId) -> Cow<'_, Spend> {
    if holds_measure(m, team, Measure::GrudgeMatch) {
        Cow::Owned(Spend {
            fouled: Vec::new(),
            ..m.turn.spend.clone()
        })
    } else {
        Cow::Borrowed(&m.turn.spend)
    }
}

#[must_use]
pub fn foul_spent(m: &Match, team: TeamId, against: TeamId) -> bool {
    !may_spend(&m.format, &spend_for(m, team), Declaration::Foul(against))
}

#[must_use]
pub fn rush_modifier(m: &Match, player: &Player) -> i32 {
    let moles = i32::from(rivals_prayed_for(
        m,
        player.team,
        Prayer::MolesUnderThePitch,
    ));
    weather_effects(m.weather).rush - moles + souvenir_modifier(m, player.id, SouvenirRoll::Rush)
}

#[must_use]
pub fn under_scrutiny(m: &Match, fouler_team: TeamId) -> bool {
    rivals_prayed_for(m, fouler_team, Prayer::UnderScrutiny)
}

pub fn trapdoor_opens(m: &mut Match, player: PlayerId, square: Square) -> Flow<bool> {
    if !m.format.layout.is_trapdoor(square) || !prayer_in_play(m, Prayer::TreacherousTrapdoor) {
        return Ok(false);
    }
    let faller = m.player(player)?;
    let (reason, team) = (format!("Trapdoor ({})", faller.name()), faller.team);
    Ok(m.roll_d6(&reason, Some(team))? == 1)
}

#[must_use]
pub fn banana_skin_team(m: &Match, square: Square, opponents: &[&Player]) -> Option<TeamId> {
    let marker = marking_players(square, opponents).next()?;
    holds_measure(m, marker.team, Measure::DiscardedBananaSkin).then_some(marker.team)
}

#[derive(Clone, Debug)]
pub struct OfferMeasureArgs {
    pub team: TeamId,
    pub player: PlayerId,
    pub measure: Measure,
    pub prompt: String,
}

pub fn offer_measure(m: &mut Match, args: OfferMeasureArgs) -> Flow<bool> {
    let OfferMeasureArgs {
        team,
        player,
        measure,
        prompt,
    } = args;
    let is_accepted = ask_plain_reaction(
        m,
        ReactionQuestion {
            player,
            chooser: team,
            skill: measure.word().into(),
            prompt,
            opponent: None,
            after_push: None,
            square: None,
            scatter: None,
        },
    )?;
    if is_accepted {
        spend_measure(m, team, measure)
    } else {
        Ok(false)
    }
}

pub(crate) fn ask_plain_reaction(m: &mut Match, question: ReactionQuestion) -> Flow<bool> {
    let Answer::Accept(is_accepted) = m.ask(Question::Reaction(question))? else {
        return fault("a reaction was answered with something else");
    };
    Ok(is_accepted)
}

pub fn grant_skill(m: &mut Match, player: PlayerId, skill: Skill) -> Flow<bool> {
    let pupil = m.player_mut(player)?;
    if pupil.has(skill) {
        return Ok(false);
    }
    pupil.skills.learn(Known::plain(skill));
    get_match_inducements(m)
        .grants
        .push(Grant::Skill(SkillGrant { player, skill }));
    Ok(true)
}

fn small(delta: i32) -> i8 {
    i8::try_from(delta).unwrap_or(0)
}

pub fn grant_stat(m: &mut Match, grant: StatGrant) -> Flow {
    m.player_mut(grant.player)?
        .stats
        .add(grant.stat, small(grant.delta));
    get_match_inducements(m).grants.push(Grant::Stat(grant));
    Ok(())
}

pub(super) fn grant_sports_wizard(m: &mut Match, team: TeamId) {
    get_match_inducements(m)
        .sports_wizards
        .get_or_insert_default()
        .push(team);
}

#[must_use]
pub fn holds_sports_wizard(m: &Match, team: TeamId) -> bool {
    let held = m.match_inducements.as_ref();
    let mut holders = held
        .into_iter()
        .flat_map(|held| held.sports_wizards.iter().flatten());
    holders.any(|holder| *holder == team)
}

pub fn spend_sports_wizard(m: &mut Match, team: TeamId) -> Flow {
    get_match_inducements(m)
        .sports_wizards
        .get_or_insert_default()
        .retain(|holder| *holder != team);
    Ok(())
}

pub fn turn_into_frog(m: &mut Match, player: PlayerId, drives: i32) -> Flow {
    if is_frog(m, player) {
        return Ok(());
    }
    let victim = m.player_mut(player)?;
    let stats = core::mem::replace(&mut victim.stats, FROG_STATS);
    let skills = core::mem::replace(
        &mut victim.skills,
        FROG_SKILLS
            .into_iter()
            .map(Known::plain)
            .collect::<Skills>(),
    );
    victim.add_condition(ConditionKind::Frog, None);
    let drives_left = (drives > 1).then_some(drives);
    get_match_inducements(m)
        .frogs
        .get_or_insert_default()
        .push(Frog {
            player,
            stats,
            skills,
            drives_left,
        });
    Ok(())
}

#[must_use]
pub fn is_frog(m: &Match, player: PlayerId) -> bool {
    let frogs = m
        .match_inducements
        .as_ref()
        .and_then(|held| held.frogs.as_ref());
    frogs.is_some_and(|frogs| frogs.iter().any(|frog| frog.player == player))
}

pub fn restore_frogs(m: &mut Match) -> Flow {
    let Some(held) = m.match_inducements.as_mut() else {
        return Ok(());
    };
    let frogs = held.frogs.take().unwrap_or_default();
    let (lasting, ending): (Vec<Frog>, Vec<Frog>) = frogs
        .into_iter()
        .partition(|frog| frog.drives_left.unwrap_or(1) > 1);
    let one_less = |frog: Frog| Frog {
        drives_left: frog.drives_left.map(|left| left.saturating_sub(1)),
        ..frog
    };
    held.frogs = Some(lasting.into_iter().map(one_less).collect());
    ending
        .into_iter()
        .try_for_each(|frog| restore_frog(m, frog))
}

fn restore_frog(m: &mut Match, frog: Frog) -> Flow {
    let player = m.player_mut(frog.player)?;
    player.stats = frog.stats;
    player.skills = frog.skills;
    player.remove_condition(ConditionKind::Frog);
    Ok(())
}

pub fn revoke_grant(m: &mut Match, grant: &Grant) -> Flow {
    match grant {
        Grant::Skill(SkillGrant { player, skill }) => m.player_mut(*player)?.skills.forget(*skill),
        Grant::Stat(StatGrant {
            player,
            stat,
            delta,
        }) => {
            m.player_mut(*player)?
                .stats
                .add(*stat, small(delta.saturating_neg()));
        }
    }
    Ok(())
}

pub fn revoke_match_grants(m: &mut Match) -> Flow {
    let Some(held) = m.match_inducements.as_mut() else {
        return Ok(());
    };
    let frogs = held.frogs.replace(Vec::new()).unwrap_or_default();
    let mut grants = core::mem::take(&mut held.grants);
    if let Some(variant) = &mut held.variant {
        grants.append(&mut variant.half_grants);
    }
    frogs
        .into_iter()
        .try_for_each(|frog| restore_frog(m, frog))?;
    grants.iter().try_for_each(|grant| revoke_grant(m, grant))
}

fn is_available(player: &Player) -> bool {
    !player.is_star()
        && !matches!(
            player.status,
            Status::Injured | Status::Dead | Status::Removed
        )
}

pub(super) fn available_players(m: &Match, team: TeamId) -> Vec<PlayerId> {
    m.squad(team)
        .filter(|player| is_available(player))
        .map(|player| player.id)
        .collect()
}

#[derive(Clone, Copy, Debug)]
pub(crate) struct PickRoll<'a> {
    pub label: &'a str,
    pub team: TeamId,
}

pub(crate) fn pick_random<T: Copy>(m: &mut Match, items: &[T], roll: PickRoll) -> Flow<Option<T>> {
    if items.is_empty() {
        return Ok(None);
    }
    let even = D16
        .checked_div(items.len())
        .unwrap_or(0)
        .saturating_mul(items.len());
    loop {
        let rolled = usize::try_from(m.roll_d16(roll.label, Some(roll.team))?).unwrap_or(0);
        if rolled <= even || even == 0 {
            return Ok(items.iter().copied().cycle().nth(rolled.saturating_sub(1)));
        }
    }
}

pub(crate) const fn choice_question(
    kind: ChoiceKind,
    chooser: TeamId,
    players: Vec<PlayerId>,
) -> InducementQuestion {
    InducementQuestion {
        kind,
        chooser,
        players,
        skills: None,
        stats: None,
        spells: None,
        item: None,
        optional: false,
    }
}

fn only_answer(question: &InducementQuestion) -> Option<InducementAnswer> {
    let &[player] = question.players.as_slice() else {
        return None;
    };
    let skills = question.skills.as_deref().unwrap_or_default();
    if question.optional
        || skills.len() > 1
        || question.stats.is_some()
        || question.spells.is_some()
    {
        return None;
    }
    let skill = skills.first().map(|skill| Arc::from(skill.as_str()));
    Some(InducementAnswer {
        player: Some(player),
        skill,
        ..InducementAnswer::default()
    })
}

pub(crate) fn ask_choice(m: &mut Match, question: InducementQuestion) -> Flow<InducementAnswer> {
    let Answer::Inducement(answer) = m.ask(Question::Inducement(question))? else {
        return fault("an inducement choice was answered with something else");
    };
    Ok(answer)
}

pub(super) fn choose(m: &mut Match, question: InducementQuestion) -> Flow<InducementAnswer> {
    match only_answer(&question) {
        Some(only) => Ok(only),
        None => ask_choice(m, question),
    }
}

pub(super) fn choose_player(m: &mut Match, question: InducementQuestion) -> Flow<Option<PlayerId>> {
    let options = question.players.clone();
    let answer = choose(m, question)?;
    Ok(answer.player.filter(|player| options.contains(player)))
}

fn is_offered<T: PartialEq>(choice: Option<&T>, options: Option<&Vec<T>>) -> bool {
    choice.is_some_and(|choice| options.is_some_and(|options| options.contains(choice)))
}

#[must_use]
pub fn valid_choice_answer(
    format: &Format,
    question: &InducementQuestion,
    answer: InducementAnswer,
) -> Option<InducementAnswer> {
    if question.kind == ChoiceKind::SportsWizard {
        return valid_spell(format, question, &answer);
    }
    let Some(player) = answer.player else {
        return question.optional.then(InducementAnswer::default);
    };
    let is_valid = match question.kind {
        ChoiceKind::IntensiveTraining | ChoiceKind::NoviceWizard => question
            .skills
            .iter()
            .flatten()
            .any(|skill| Some(skill.as_str()) == answer.skill.as_deref()),
        ChoiceKind::YouDope => is_offered(answer.stat.as_ref(), question.stats.as_ref()),
        ChoiceKind::IronMan
        | ChoiceKind::KnuckleDusters
        | ChoiceKind::Hangover
        | ChoiceKind::TeamCaptain
        | ChoiceKind::SportsWizard
        | ChoiceKind::MagicPotion
        | ChoiceKind::LesserMagicPotion
        | ChoiceKind::SuperiorMagicPotion
        | ChoiceKind::Souvenir => true,
    };
    (question.players.contains(&player) && is_valid).then_some(answer)
}

fn valid_spell(
    format: &Format,
    question: &InducementQuestion,
    answer: &InducementAnswer,
) -> Option<InducementAnswer> {
    let nothing = InducementAnswer::default();
    let Some(spell) = answer.spell else {
        return Some(nothing);
    };
    if !is_offered(Some(&spell), question.spells.as_ref()) {
        return None;
    }
    let cast = InducementAnswer {
        spell: Some(spell),
        ..nothing
    };
    match spell {
        Spell::Zap => {
            let target = answer
                .player
                .filter(|player| question.players.contains(player))?;
            Some(InducementAnswer {
                player: Some(target),
                ..cast
            })
        }
        Spell::Fireball => {
            let square = answer
                .square
                .filter(|&square| is_on_pitch(format, square))?;
            Some(InducementAnswer {
                square: Some(square),
                ..cast
            })
        }
    }
}
