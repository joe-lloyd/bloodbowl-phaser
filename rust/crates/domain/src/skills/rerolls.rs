use alloc::{format, vec::Vec};

use crate::{
    events::{Event, RerollUsed, SkillOutcome, SkillTriggered},
    game::{Flow, Match},
    ids::{PlayerId, TeamId},
    inducements::inventory::inducement_count,
    json::Json,
    kickoff::ball_conditions::{RerolledRoll, team_reroll_barred},
    rolls::{Check, Checked},
    rules::veteran::VETERAN_REROLL_KINDS,
    skill::Skill,
    skills::{
        contexts::TeamRerollGateContext,
        folds::fold_team_reroll_gate,
        reroll_arbiter::{
            consume_once, consume_skill_reroll, consume_team_reroll, consume_veteran_reroll,
            mark_team_reroll_used, once_available, skill_reroll_available, team_reroll_available,
            veteran_reroll_available,
        },
    },
    state::{
        inducements::Inducement,
        player::Player,
        questions::{Answer, Question, RerollQuestion, RerollSource, RollKind},
    },
};

pub const PRO_TARGET: i32 = 3;

pub trait RollLike {
    fn is_success(&self) -> bool;
    fn roll(&self) -> i32;
    fn needed(&self) -> Option<i32>;
}

impl RollLike for Checked {
    fn is_success(&self) -> bool {
        self.success
    }

    fn roll(&self) -> i32 {
        self.roll
    }

    fn needed(&self) -> Option<i32> {
        Some(self.needed)
    }
}

const fn rerolls(skill: Skill) -> Option<RollKind> {
    if matches!(skill, Skill::Dodge) {
        Some(RollKind::Dodge)
    } else if matches!(skill, Skill::SureHands) {
        Some(RollKind::Pickup)
    } else if matches!(skill, Skill::Catch) {
        Some(RollKind::Catch)
    } else if matches!(skill, Skill::Pass) {
        Some(RollKind::Pass)
    } else if matches!(skill, Skill::SureFeet) {
        Some(RollKind::Rush)
    } else {
        None
    }
}

fn find_skill_source(m: &Match, player: &Player, kind: RollKind) -> Option<Skill> {
    player
        .skills
        .iter()
        .map(|known| known.skill)
        .find(|&skill| rerolls(skill) == Some(kind) && skill_reroll_available(m, player.id, skill))
}

#[derive(Clone, Debug, PartialEq)]
pub struct AvailableRerolls {
    pub sources: Vec<RerollSource>,
    pub skill_source: Option<Skill>,
}

#[derive(Clone, Copy)]
pub struct AvailableRerollsArgs<'a> {
    pub player: &'a Player,
    pub kind: RollKind,
    pub is_skill_allowed: bool,
}

fn is_team_reroll_open(m: &Match, player: &Player, kind: RollKind) -> bool {
    let rolled = if kind == RollKind::Pickup {
        RerolledRoll::Pickup
    } else {
        RerolledRoll::Other
    };
    team_reroll_available(m, player.team) && !team_reroll_barred(m, rolled)
}

fn is_pro_open(m: &Match, player: &Player) -> bool {
    player.has(Skill::Pro)
        && m.active_as(player.id).is_some()
        && once_available(m, player.id, Skill::Pro)
}

#[must_use]
pub fn available_rerolls(m: &Match, args: AvailableRerollsArgs) -> AvailableRerolls {
    let AvailableRerollsArgs {
        player,
        kind,
        is_skill_allowed,
    } = args;
    let skill_source = if is_skill_allowed {
        find_skill_source(m, player, kind)
    } else {
        None
    };
    let is_veteran_open =
        VETERAN_REROLL_KINDS.contains(&kind) && veteran_reroll_available(m, player.id);
    let offers = [
        (RerollSource::Skill, skill_source.is_some()),
        (RerollSource::Team, is_team_reroll_open(m, player, kind)),
        (RerollSource::Pro, is_pro_open(m, player)),
        (RerollSource::Veteran, is_veteran_open),
    ];
    let sources = offers
        .into_iter()
        .filter(|(_, is_open)| *is_open)
        .map(|(source, _)| source)
        .collect();
    AvailableRerolls {
        sources,
        skill_source,
    }
}

#[derive(Clone, Copy)]
struct Spent {
    player: PlayerId,
    source: RerollSource,
    skill: Option<Skill>,
    kind: RollKind,
}

fn attempt_pro(m: &mut Match, spent: Spent) -> Flow<bool> {
    let Spent { player, kind, .. } = spent;
    consume_once(m, player, Skill::Pro)?;
    let name = m.player(player)?.card.name.clone();
    let check = Check {
        reason: "Pro",
        target: PRO_TARGET,
        modifier: 0,
        player: Some(&name),
        team: None,
    };
    let is_passed = m.roll_skill_check(check)?.success;
    let trigger = if is_passed {
        SkillTriggered::of(
            player,
            Skill::Pro,
            format!("Pro: re-roll the failed {kind}"),
        )
        .ending(SkillOutcome::Passed)
    } else {
        SkillTriggered::of(
            player,
            Skill::Pro,
            "Pro: the attempt fails — no other re-roll may be used",
        )
        .ending(SkillOutcome::Failed)
    };
    m.emit(Event::SkillTriggered(trigger))?;
    Ok(is_passed)
}

fn spend_reroll(m: &mut Match, spent: Spent) -> Flow<bool> {
    match (spent.source, spent.skill) {
        (RerollSource::Pro, _) => attempt_pro(m, spent),
        (RerollSource::Skill, Some(skill)) => {
            consume_skill_reroll(m, spent.player, skill)?;
            Ok(true)
        }
        (RerollSource::Veteran, _) => {
            consume_veteran_reroll(m, spent.player)?;
            Ok(true)
        }
        (RerollSource::Team, _) | (RerollSource::Skill, None) => spend_team_reroll(m, spent.player),
    }
}

pub struct WithRerollOfferArgs<'a, T> {
    pub player: PlayerId,
    pub kind: RollKind,
    pub is_skill_allowed: bool,
    pub roll_name: Option<&'a str>,
    pub do_roll: &'a mut dyn FnMut(&mut Match) -> Flow<T>,
}

impl<'a, T> WithRerollOfferArgs<'a, T> {
    pub fn of(
        player: PlayerId,
        kind: RollKind,
        do_roll: &'a mut dyn FnMut(&mut Match) -> Flow<T>,
    ) -> Self {
        Self {
            player,
            kind,
            is_skill_allowed: true,
            roll_name: None,
            do_roll,
        }
    }
}

fn chosen_source(m: &mut Match, question: RerollQuestion) -> Flow<Option<RerollSource>> {
    let sources = question.sources.clone();
    let answer = m.ask(Question::Reroll(question))?;
    let Answer::Reroll {
        accept: true,
        source,
    } = answer
    else {
        return Ok(None);
    };
    Ok(source
        .filter(|source| sources.contains(source))
        .or_else(|| sources.first().copied()))
}

pub fn with_reroll_offer<T: RollLike>(m: &mut Match, args: WithRerollOfferArgs<T>) -> Flow<T> {
    let WithRerollOfferArgs {
        player,
        kind,
        is_skill_allowed,
        roll_name,
        do_roll,
    } = args;
    let first = do_roll(m)?;
    if first.is_success() {
        return Ok(first);
    }
    let roller = m.player(player)?;
    let AvailableRerolls {
        sources,
        skill_source,
    } = available_rerolls(
        m,
        AvailableRerollsArgs {
            player: roller,
            kind,
            is_skill_allowed,
        },
    );
    if sources.is_empty() {
        return Ok(first);
    }
    let question = RerollQuestion {
        player,
        chooser: roller.team,
        roll_kind: kind,
        roll_name: roll_name.map(Into::into),
        sources,
        skill: skill_source.map(|skill| skill.word().into()),
        roll: first.roll(),
        needed: first.needed(),
    };
    let Some(source) = chosen_source(m, question)? else {
        return Ok(first);
    };
    let spent = Spent {
        player,
        source,
        skill: skill_source,
        kind,
    };
    if !spend_reroll(m, spent)? {
        return Ok(first);
    }
    let second = do_roll(m)?;
    announce_reroll(m, spent, (&first, &second))?;
    Ok(second)
}

fn announce_reroll(
    m: &mut Match,
    spent: Spent,
    (before, after): (&impl RollLike, &impl RollLike),
) -> Flow {
    let Spent {
        player,
        source,
        skill,
        kind,
    } = spent;
    let skill = skill.filter(|_| source == RerollSource::Skill);
    if let Some(skill) = skill {
        let outcome = if after.is_success() {
            SkillOutcome::Passed
        } else {
            SkillOutcome::Failed
        };
        let effect = format!("{skill}: reroll the failed {kind}");
        m.emit(Event::SkillTriggered(
            SkillTriggered::of(player, skill, effect).ending(outcome),
        ))?;
    }
    m.emit(Event::RerollUsed(RerollUsed {
        player,
        source,
        roll_kind: kind.word().into(),
        skill: skill.map(|skill| skill.word().into()),
        before: Json::Whole(before.roll().into()),
        after: Json::Whole(after.roll().into()),
    }))
}

pub fn spend_team_reroll(m: &mut Match, player: PlayerId) -> Flow<bool> {
    let team = m.player(player)?.team;
    let mut gate = TeamRerollGateContext {
        player,
        allowed: true,
        triggers: Vec::new(),
    };
    fold_team_reroll_gate(m, &mut gate)?;
    m.announce(gate.triggers)?;
    if does_snack_stand_free_it(m, team)? {
        mark_team_reroll_used(m, team)?;
    } else {
        consume_team_reroll(m, team)?;
    }
    Ok(gate.allowed)
}

fn does_snack_stand_free_it(m: &mut Match, team: TeamId) -> Flow<bool> {
    if inducement_count(m, team, Inducement::SnackStand) == 0 {
        return Ok(false);
    }
    let is_free = m.roll_d6("Snack Stand", Some(team))? == 6;
    if is_free {
        m.emit(Event::GameLog(
            "Snack Stand: a natural 6, the Team Re-roll is free".into(),
        ))?;
    }
    Ok(is_free)
}
