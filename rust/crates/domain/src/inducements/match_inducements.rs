use alloc::{borrow::Cow, format, string::String, sync::Arc, vec::Vec};

use crate::{
    events::Event,
    game::{Flow, Match, fault},
    ids::{PlayerId, TeamId},
    inducements::{
        desperate_measures::roll_desperate_measures,
        inventory::inducement_count,
        prayers_to_nuffle::roll_prayers_to_nuffle,
        souvenir_modifiers::{SouvenirRoll, souvenir_modifier},
    },
    kickoff::drive_effects::get_drive_effects,
    progression::skill_table::eligible_skills,
    rules::{
        marking::marking_players,
        pitch_squares::is_on_pitch,
        team_captain::{appoint_team_captain, captain_vacancy_candidates},
        turn_spend::{Declaration, may_spend},
        weather::weather_effects,
    },
    skill::{Known, Skill, Skills},
    square::Square,
    state::{
        inducements::{Frog, Grant, HeldMeasure, Inducement, MatchInducements, Measure, Prayer, SkillGrant, StatGrant},
        player::{Player, Stats},
        questions::{Answer, ChoiceKind, InducementAnswer, InducementQuestion, Question, ReactionQuestion, Spell},
        turn::Spend,
        words::{ConditionKind, Stat, Status},
    },
    variants::Format,
};

const FROG_STATS: Stats = Stats { ma: 5, st: 1, ag: 2, pa: 0, av: 5 };
const FROG_SKILLS: [Skill; 6] =
    [Skill::Dodge, Skill::Leap, Skill::NoBall, Skill::Stunty, Skill::Titchy, Skill::VeryLongLegs];
const MOST_ARMOUR: i8 = 11;
const MOST_STRENGTH: i8 = 8;
const BEST_AGILITY: i8 = 1;
const D16: usize = 16;

pub fn get_match_inducements(m: &mut Match) -> &mut MatchInducements {
    m.match_inducements.get_or_insert_default()
}

fn prayers(m: &Match) -> impl Iterator<Item = (TeamId, &Vec<Prayer>)> {
    m.match_inducements.iter().flat_map(|held| held.prayers.iter())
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
    let held = m.match_inducements.as_ref().and_then(|held| held.measures.get(team));
    held.is_some_and(|held| held.iter().any(|entry| entry.measure == measure && !entry.used))
}

pub fn spend_measure(m: &mut Match, team: TeamId, measure: Measure) -> Flow<bool> {
    let held = m.match_inducements.as_mut().and_then(|held| held.measures.get_mut(team));
    let entry = held.into_iter().flatten().find(|entry| entry.measure == measure && !entry.used);
    let Some(entry) = entry else {
        return Ok(false);
    };
    entry.used = true;
    Ok(true)
}

#[must_use]
pub fn spend_for(m: &Match, team: TeamId) -> Cow<'_, Spend> {
    if holds_measure(m, team, Measure::GrudgeMatch) {
        Cow::Owned(Spend { fouled: Vec::new(), ..m.turn.spend.clone() })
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
    let moles = i32::from(rivals_prayed_for(m, player.team, Prayer::MolesUnderThePitch));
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
    let OfferMeasureArgs { team, player, measure, prompt } = args;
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
    if is_accepted { spend_measure(m, team, measure) } else { Ok(false) }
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
    get_match_inducements(m).grants.push(Grant::Skill(SkillGrant { player, skill }));
    Ok(true)
}

fn small(delta: i32) -> i8 {
    i8::try_from(delta).unwrap_or(0)
}

pub fn grant_stat(m: &mut Match, grant: StatGrant) -> Flow {
    m.player_mut(grant.player)?.stats.add(grant.stat, small(grant.delta));
    get_match_inducements(m).grants.push(Grant::Stat(grant));
    Ok(())
}

fn grant_sports_wizard(m: &mut Match, team: TeamId) {
    get_match_inducements(m).sports_wizards.get_or_insert_default().push(team);
}

#[must_use]
pub fn holds_sports_wizard(m: &Match, team: TeamId) -> bool {
    let wizards = m.match_inducements.as_ref().and_then(|held| held.sports_wizards.as_ref());
    wizards.is_some_and(|wizards| wizards.contains(&team))
}

pub fn spend_sports_wizard(m: &mut Match, team: TeamId) -> Flow {
    get_match_inducements(m).sports_wizards.get_or_insert_default().retain(|holder| *holder != team);
    Ok(())
}

pub fn turn_into_frog(m: &mut Match, player: PlayerId, drives: i32) -> Flow {
    if is_frog(m, player) {
        return Ok(());
    }
    let victim = m.player_mut(player)?;
    let stats = core::mem::replace(&mut victim.stats, FROG_STATS);
    let skills = core::mem::replace(&mut victim.skills, FROG_SKILLS.into_iter().map(Known::plain).collect::<Skills>());
    victim.add_condition(ConditionKind::Frog, None);
    let drives_left = (drives > 1).then_some(drives);
    get_match_inducements(m).frogs.get_or_insert_default().push(Frog { player, stats, skills, drives_left });
    Ok(())
}

#[must_use]
pub fn is_frog(m: &Match, player: PlayerId) -> bool {
    let frogs = m.match_inducements.as_ref().and_then(|held| held.frogs.as_ref());
    frogs.is_some_and(|frogs| frogs.iter().any(|frog| frog.player == player))
}

pub fn restore_frogs(m: &mut Match) -> Flow {
    let Some(held) = m.match_inducements.as_mut() else {
        return Ok(());
    };
    let frogs = held.frogs.take().unwrap_or_default();
    let (lasting, ending): (Vec<Frog>, Vec<Frog>) =
        frogs.into_iter().partition(|frog| frog.drives_left.unwrap_or(1) > 1);
    let one_less = |frog: Frog| Frog { drives_left: frog.drives_left.map(|left| left.saturating_sub(1)), ..frog };
    held.frogs = Some(lasting.into_iter().map(one_less).collect());
    ending.into_iter().try_for_each(|frog| restore_frog(m, frog))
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
        Grant::Stat(StatGrant { player, stat, delta }) => {
            m.player_mut(*player)?.stats.add(*stat, small(delta.saturating_neg()));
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
    frogs.into_iter().try_for_each(|frog| restore_frog(m, frog))?;
    grants.iter().try_for_each(|grant| revoke_grant(m, grant))
}

fn is_available(player: &Player) -> bool {
    !player.is_star() && !matches!(player.status, Status::Injured | Status::Dead | Status::Removed)
}

fn available_players(m: &Match, team: TeamId) -> Vec<PlayerId> {
    m.squad(team).filter(|player| is_available(player)).map(|player| player.id).collect()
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
    let even = D16.checked_div(items.len()).unwrap_or(0).saturating_mul(items.len());
    loop {
        let rolled = usize::try_from(m.roll_d16(roll.label, Some(roll.team))?).unwrap_or(0);
        if rolled <= even || even == 0 {
            return Ok(items.iter().copied().cycle().nth(rolled.saturating_sub(1)));
        }
    }
}

pub(crate) const fn choice_question(kind: ChoiceKind, chooser: TeamId, players: Vec<PlayerId>) -> InducementQuestion {
    InducementQuestion { kind, chooser, players, skills: None, stats: None, spells: None, item: None, optional: false }
}

fn only_answer(question: &InducementQuestion) -> Option<InducementAnswer> {
    let &[player] = question.players.as_slice() else {
        return None;
    };
    let skills = question.skills.as_deref().unwrap_or_default();
    if question.optional || skills.len() > 1 || question.stats.is_some() || question.spells.is_some() {
        return None;
    }
    let skill = skills.first().map(|skill| Arc::from(skill.as_str()));
    Some(InducementAnswer { player: Some(player), skill, ..InducementAnswer::default() })
}

pub(crate) fn ask_choice(m: &mut Match, question: InducementQuestion) -> Flow<InducementAnswer> {
    let Answer::Inducement(answer) = m.ask(Question::Inducement(question))? else {
        return fault("an inducement choice was answered with something else");
    };
    Ok(answer)
}

fn choose(m: &mut Match, question: InducementQuestion) -> Flow<InducementAnswer> {
    match only_answer(&question) {
        Some(only) => Ok(only),
        None => ask_choice(m, question),
    }
}

fn choose_player(m: &mut Match, question: InducementQuestion) -> Flow<Option<PlayerId>> {
    let options = question.players.clone();
    let answer = choose(m, question)?;
    Ok(answer.player.filter(|player| options.contains(player)))
}

fn announce(m: &mut Match, text: String) -> Flow {
    m.emit(Event::GameLog(text))
}

#[derive(Clone, Copy)]
struct Blessing {
    player: PlayerId,
    skill: Skill,
    prayer: Prayer,
}

fn grant_chosen_skill(m: &mut Match, blessing: Blessing) -> Flow {
    let Blessing { player, skill, prayer } = blessing;
    if !grant_skill(m, player, skill)? {
        return Ok(());
    }
    let text = format!("{prayer}: {} gains {skill}", m.player(player)?.name());
    announce(m, text)
}

#[derive(Clone, Copy)]
struct Prayed {
    team: TeamId,
    prayer: Prayer,
}

fn random_available(m: &mut Match, prayed: Prayed) -> Flow<Option<PlayerId>> {
    let pool = available_players(m, prayed.team);
    pick_random(m, &pool, PickRoll { label: prayed.prayer.word(), team: prayed.team })
}

fn bless_random_player(m: &mut Match, prayed: Prayed, skill: Skill) -> Flow {
    match random_available(m, prayed)? {
        Some(player) => grant_chosen_skill(m, Blessing { player, skill, prayer: prayed.prayer }),
        None => Ok(()),
    }
}

fn iron_man(m: &mut Match, team: TeamId) -> Flow {
    let mut options = available_players(m, team);
    options.retain(|&player| m.find(player).is_some_and(|player| player.stats.av < MOST_ARMOUR));
    if options.is_empty() {
        return Ok(());
    }
    let Some(player) = choose_player(m, choice_question(ChoiceKind::IronMan, team, options))? else {
        return Ok(());
    };
    grant_stat(m, StatGrant { player, stat: Stat::Av, delta: 1 })?;
    let text = format!("Iron Man: {} gains +1 AV", m.player(player)?.name());
    announce(m, text)
}

fn knuckle_dusters(m: &mut Match, team: TeamId) -> Flow {
    let mut options = available_players(m, team);
    options.retain(|&player| m.find(player).is_some_and(|player| !player.has(Skill::MightyBlow)));
    if options.is_empty() {
        return Ok(());
    }
    match choose_player(m, choice_question(ChoiceKind::KnuckleDusters, team, options))? {
        Some(player) => {
            grant_chosen_skill(m, Blessing { player, skill: Skill::MightyBlow, prayer: Prayer::KnuckleDusters })
        }
        None => Ok(()),
    }
}

fn intensive_training(m: &mut Match, team: TeamId) -> Flow {
    let prayed = Prayed { team, prayer: Prayer::IntensiveTraining };
    let Some(player) = random_available(m, prayed)? else {
        return Ok(());
    };
    let pupil = m.player(player)?;
    let skills = eligible_skills(pupil, pupil.card.primary.as_deref().unwrap_or_default());
    if skills.is_empty() {
        return Ok(());
    }
    let question = InducementQuestion {
        skills: Some(skills.iter().map(|skill| skill.word().into()).collect()),
        ..choice_question(ChoiceKind::IntensiveTraining, team, Vec::from([player]))
    };
    let answer = choose(m, question)?;
    let chosen = skills.into_iter().find(|skill| Some(skill.word()) == answer.skill.as_deref());
    match chosen {
        Some(skill) => grant_chosen_skill(m, Blessing { player, skill, prayer: prayed.prayer }),
        None => Ok(()),
    }
}

fn apply_prayer(m: &mut Match, prayed: Prayed) -> Flow {
    let Prayed { team, prayer } = prayed;
    match prayer {
        Prayer::TreacherousTrapdoor | Prayer::MolesUnderThePitch | Prayer::UnderScrutiny => {
            let text = format!("{} prayed for {prayer}", m.team(team)?.name());
            announce(m, text)
        }
        Prayer::Stiletto => bless_random_player(m, prayed, Skill::Stab),
        Prayer::BlessingOfNuffle => bless_random_player(m, prayed, Skill::Pro),
        Prayer::IronMan => iron_man(m, team),
        Prayer::KnuckleDusters => knuckle_dusters(m, team),
        Prayer::IntensiveTraining => intensive_training(m, team),
    }
}

fn offer_hangover(m: &mut Match, team: TeamId) -> Flow {
    if !holds_measure(m, team, Measure::Hangover) {
        return Ok(());
    }
    let Some(opposition) = m.team_ids().find(|other| *other != team) else {
        return Ok(());
    };
    let options = available_players(m, opposition);
    let question = InducementQuestion { optional: true, ..choice_question(ChoiceKind::Hangover, team, options) };
    let Some(player) = choose_player(m, question)? else {
        return Ok(());
    };
    if !spend_measure(m, team, Measure::Hangover)? {
        return Ok(());
    }
    confine_to_reserves(m, player);
    let text = format!("Hangover: {} misses the first drive", m.player(player)?.name());
    announce(m, text)
}

pub(crate) fn confine_to_reserves(m: &mut Match, player: PlayerId) {
    if let Some(modifiers) = get_drive_effects(m).modifiers.or_default(player) {
        modifiers.confined = Some(true);
    }
}

fn roll_on_tables(m: &mut Match, team: TeamId) -> Flow {
    let bought = inducement_count(m, team, Inducement::PrayersToNuffle);
    let records = roll_prayers_to_nuffle(m, team, bought)?;
    let prayers = records.iter().map(|record| record.prayer).collect();
    if let Some(inducements) = &mut m.inducements {
        inducements.prayer_log.extend(records);
    }
    get_match_inducements(m).prayers.set(team, prayers);
    let bought = inducement_count(m, team, Inducement::DesperateMeasures);
    let measures = roll_desperate_measures(m, team, bought)?;
    let held = measures.iter().map(|&measure| HeldMeasure { measure, used: false }).collect();
    get_match_inducements(m).measures.set(team, held);
    for measure in measures {
        let text = format!("{} holds {measure}", m.team(team)?.name());
        announce(m, text)?;
    }
    Ok(())
}

fn read_magic_scroll(m: &mut Match, team: TeamId) -> Flow {
    if !spend_measure(m, team, Measure::MagicScroll)? {
        return Ok(());
    }
    grant_sports_wizard(m, team);
    let text = format!("Magic Scroll: {} gains a Sports-Wizard", m.team(team)?.name());
    announce(m, text)
}

pub fn resolve_pregame_inducements(m: &mut Match) -> Flow {
    if core::mem::replace(&mut get_match_inducements(m).rolled, true) {
        return Ok(());
    }
    let teams: Vec<TeamId> = m.team_ids().collect();
    teams.iter().try_for_each(|&team| roll_on_tables(m, team))?;
    let prayed: Vec<Prayed> = prayers(m)
        .flat_map(|(team, held)| held.iter().map(move |&prayer| Prayed { team, prayer }))
        .collect();
    for prayer in prayed {
        apply_prayer(m, prayer)?;
        m.let_caller_finish()?;
    }
    for &team in &teams {
        offer_hangover(m, team)?;
        m.let_caller_finish()?;
    }
    teams.iter().try_for_each(|&team| read_magic_scroll(m, team))
}

pub fn appoint_team_captains(m: &mut Match) -> Flow {
    for team in m.team_ids() {
        let candidates: Vec<PlayerId> =
            captain_vacancy_candidates(m, m.team(team)?).iter().map(|player| player.id).collect();
        if candidates.is_empty() {
            continue;
        }
        let question =
            InducementQuestion { optional: true, ..choice_question(ChoiceKind::TeamCaptain, team, candidates) };
        let Some(chosen) = choose_player(m, question)? else {
            continue;
        };
        appoint_team_captain(m, team, chosen)?;
        let text = format!("{} is {}'s new Team Captain", m.player(chosen)?.name(), m.team(team)?.name());
        announce(m, text)?;
    }
    Ok(())
}

fn may_grow(player: &Player) -> bool {
    player.at.is_some() && (player.stats.st < MOST_STRENGTH || player.stats.ag > BEST_AGILITY)
}

#[derive(Clone, Copy)]
struct Dope {
    team: TeamId,
    player: PlayerId,
    stat: Stat,
}

fn dope(m: &mut Match, dope: Dope) -> Flow {
    let Dope { team, player, stat } = dope;
    let stats = m.player(player)?.stats;
    let (is_capped, delta) = if stat == Stat::St {
        (stats.st >= MOST_STRENGTH, 1)
    } else {
        (stats.ag <= BEST_AGILITY, -1)
    };
    if is_capped || !spend_measure(m, team, Measure::YouDope)? {
        return Ok(());
    }
    grant_stat(m, StatGrant { player, stat, delta })?;
    get_match_inducements(m).doped.push(player);
    let text = format!("You Dope!: {} gains +1 {stat}", m.player(player)?.name());
    announce(m, text)
}

pub fn offer_you_dope(m: &mut Match) -> Flow {
    for team in m.team_ids() {
        let options: Vec<PlayerId> = m.squad(team).filter(|player| may_grow(player)).map(|player| player.id).collect();
        if options.is_empty() || !holds_measure(m, team, Measure::YouDope) {
            continue;
        }
        let question = InducementQuestion {
            stats: Some(Vec::from([Stat::St, Stat::Ag])),
            optional: true,
            ..choice_question(ChoiceKind::YouDope, team, options.clone())
        };
        let answer = choose(m, question)?;
        let player = answer.player.filter(|player| options.contains(player));
        if let (Some(player), Some(stat)) = (player, answer.stat) {
            dope(m, Dope { team, player, stat })?;
        }
    }
    Ok(())
}

pub fn roll_you_dope_collapse(m: &mut Match, players: &[PlayerId]) -> Flow<Vec<PlayerId>> {
    let Some(held) = &m.match_inducements else {
        return Ok(Vec::new());
    };
    let doped = held.doped.clone();
    let mut collapsed = Vec::new();
    for &id in players.iter().filter(|player| doped.contains(player)) {
        let player = m.player(id)?;
        if player.at.is_none() {
            continue;
        }
        let (reason, team) = (format!("You Dope! ({})", player.name()), player.team);
        if m.roll_d6(&reason, Some(team))? <= 2 {
            collapsed.push(id);
        }
    }
    get_match_inducements(m).no_recovery.clone_from(&collapsed);
    Ok(collapsed)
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
        ChoiceKind::IntensiveTraining | ChoiceKind::NoviceWizard => {
            question.skills.iter().flatten().any(|skill| Some(skill.as_str()) == answer.skill.as_deref())
        }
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

fn valid_spell(format: &Format, question: &InducementQuestion, answer: &InducementAnswer) -> Option<InducementAnswer> {
    let nothing = InducementAnswer::default();
    let Some(spell) = answer.spell else {
        return Some(nothing);
    };
    if !is_offered(Some(&spell), question.spells.as_ref()) {
        return None;
    }
    let cast = InducementAnswer { spell: Some(spell), ..nothing };
    match spell {
        Spell::Zap => {
            let target = answer.player.filter(|player| question.players.contains(player))?;
            Some(InducementAnswer { player: Some(target), ..cast })
        }
        Spell::Fireball => {
            let square = answer.square.filter(|&square| is_on_pitch(format, square))?;
            Some(InducementAnswer { square: Some(square), ..cast })
        }
    }
}
