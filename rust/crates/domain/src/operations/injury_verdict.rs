use alloc::{format, string::String};

use crate::{
    events::{CasualtyCause, Event, InjuryResult, PlayerCasualtyInflicted, SkillTriggered},
    game::{Flow, Match},
    ids::PlayerId,
    rules::{
        casualty_credit::earns_casualty_spp,
        injury_tables::{
            InjuryBand, Knockout, LastingInjury, casualty_grade, casualty_grade_injuries,
            casualty_type, lasting_injury, reduce_characteristic,
        },
    },
    skill::Skill,
    state::{
        questions::{CasualtyGrade, CasualtyType},
        words::Injury,
    },
    variants::InjuryTable,
};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct CasualtyRecord {
    pub result: InjuryResult,
    pub grade: CasualtyGrade,
    pub lasting: Option<LastingInjury>,
}

impl From<CasualtyGrade> for CasualtyRecord {
    fn from(grade: CasualtyGrade) -> Self {
        Self {
            result: grade_result(grade),
            grade,
            lasting: None,
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct InjuryVerdict {
    pub result: InjuryResult,
    pub casualty: Option<CasualtyRecord>,
    pub knockout: Knockout,
}

const fn grade_result(grade: CasualtyGrade) -> InjuryResult {
    match grade {
        CasualtyGrade::BadlyHurt => InjuryResult::BadlyHurt,
        CasualtyGrade::Dead => InjuryResult::Dead,
        CasualtyGrade::SeriouslyHurt
        | CasualtyGrade::SeriousInjury
        | CasualtyGrade::LastingInjury => InjuryResult::SeriouslyHurt,
    }
}

const fn result_grade(result: InjuryResult) -> CasualtyGrade {
    match casualty_type(result) {
        CasualtyType::BadlyHurt => CasualtyGrade::BadlyHurt,
        CasualtyType::SeriouslyHurt => CasualtyGrade::SeriouslyHurt,
        CasualtyType::Dead => CasualtyGrade::Dead,
    }
}

const fn short_casualty(d6: i32) -> CasualtyGrade {
    match d6 {
        ..=3 => CasualtyGrade::BadlyHurt,
        4 | 5 => CasualtyGrade::SeriouslyHurt,
        6.. => CasualtyGrade::Dead,
    }
}

fn roll_short_casualty(m: &mut Match, player: PlayerId) -> Flow<CasualtyRecord> {
    let hurt = m.player(player)?;
    let (reason, team) = (format!("Casualty D6 ({})", hurt.name()), hurt.team);
    let roll = m.roll_d6(&reason, Some(team))?;
    Ok(short_casualty(roll).into())
}

pub fn roll_casualty(m: &mut Match, player: PlayerId, table: InjuryTable) -> Flow<CasualtyRecord> {
    match table {
        InjuryTable::Standard => roll_rulebook_casualty(m, player),
        InjuryTable::Sevens | InjuryTable::BeachBowl => roll_short_casualty(m, player),
    }
}

fn announce_decay(m: &mut Match, player: PlayerId, grade: CasualtyGrade) -> Flow {
    let effect = format!("Decay: +1 to the Casualty Roll makes it {grade}");
    m.emit(Event::SkillTriggered(SkillTriggered::of(
        player,
        Skill::Decay,
        effect,
    )))
}

fn roll_lasting_injury(m: &mut Match, player: PlayerId) -> Flow<LastingInjury> {
    let hurt = m.player(player)?;
    let (reason, team) = (format!("Lasting Injury ({})", hurt.name()), hurt.team);
    Ok(lasting_injury(m.roll_d6(&reason, Some(team))?))
}

fn roll_rulebook_casualty(m: &mut Match, player: PlayerId) -> Flow<CasualtyRecord> {
    let hurt = m.player(player)?;
    let niggles = hurt
        .injuries
        .iter()
        .filter(|injury| **injury == Injury::NigglingInjury)
        .count();
    let niggles = i32::try_from(niggles).unwrap_or(i32::MAX);
    let decay = i32::from(hurt.has(Skill::Decay));
    let (reason, team) = (format!("Casualty Roll ({})", hurt.name()), hurt.team);
    let total = m.roll_d16(&reason, Some(team))?.saturating_add(niggles);
    let grade = casualty_grade(total.saturating_add(decay));
    if grade != casualty_grade(total) {
        announce_decay(m, player, grade)?;
    }
    let lasting = if grade == CasualtyGrade::LastingInjury {
        Some(roll_lasting_injury(m, player)?)
    } else {
        None
    };
    Ok(CasualtyRecord {
        lasting,
        ..grade.into()
    })
}

pub fn injury_verdict(m: &mut Match, band: InjuryBand, player: PlayerId) -> Flow<InjuryVerdict> {
    let result = match band {
        InjuryBand::CasualtyRoll => {
            let casualty = roll_rulebook_casualty(m, player)?;
            let result = casualty.result;
            return Ok(InjuryVerdict {
                result,
                casualty: Some(casualty),
                knockout: Knockout::Ordinary,
            });
        }
        InjuryBand::Stunned => InjuryResult::Stunned,
        InjuryBand::Ko | InjuryBand::SeriousKo => InjuryResult::Ko,
        InjuryBand::BadlyHurt => InjuryResult::BadlyHurt,
        InjuryBand::SeriouslyHurt => InjuryResult::SeriouslyHurt,
        InjuryBand::Dead => InjuryResult::Dead,
    };
    let knockout = if band == InjuryBand::SeriousKo {
        Knockout::Serious
    } else {
        Knockout::Ordinary
    };
    Ok(InjuryVerdict {
        result,
        casualty: None,
        knockout,
    })
}

#[must_use]
pub fn casualty_record_for(result: InjuryResult, record: Option<CasualtyRecord>) -> CasualtyRecord {
    record
        .filter(|record| record.result == result)
        .unwrap_or_else(|| CasualtyRecord {
            result,
            grade: result_grade(result),
            lasting: None,
        })
}

pub fn record_casualty(m: &mut Match, player: PlayerId, grade: CasualtyGrade) -> Flow {
    m.player_mut(player)?
        .injuries
        .extend(casualty_grade_injuries(grade));
    Ok(())
}

#[must_use]
pub fn casualty_label(grade: CasualtyGrade, lasting: Option<LastingInjury>) -> String {
    lasting.map_or_else(
        || grade.word().into(),
        |lasting| format!("{grade}, {}", lasting.name),
    )
}

pub fn suffer_lasting_injury(m: &mut Match, player: PlayerId, lasting: LastingInjury) -> Flow {
    let LastingInjury { name, stat, injury } = lasting;
    let hurt = m.player_mut(player)?;
    let has_got_worse = reduce_characteristic(&mut hurt.stats, stat);
    if has_got_worse {
        hurt.injuries.push(injury);
    }
    let who = hurt.name();
    let text = if has_got_worse {
        format!("{name}: {who} loses a point of {stat}")
    } else {
        format!(
            "{name}: {who}'s {stat} is already as bad as it gets, so it is a Miss Next Game only"
        )
    };
    m.emit(Event::GameLog(text))
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Blame {
    pub caused_by: Option<PlayerId>,
    pub cause: CasualtyCause,
}

pub(crate) fn inflict_casualty(m: &mut Match, victim: PlayerId, blame: Blame) -> Flow {
    let Blame { caused_by, cause } = blame;
    let causer = caused_by.and_then(|causer| m.find(causer));
    let spp_eligible = earns_casualty_spp(causer, m.player(victim)?, cause);
    m.emit(Event::PlayerCasualtyInflicted(PlayerCasualtyInflicted {
        causer: caused_by,
        victim,
        cause,
        spp_eligible,
    }))
}

pub fn record_serious_knockout(m: &mut Match, player: PlayerId, blame: Blame) -> Flow {
    m.serious_knockouts.get_or_insert_default().push(player);
    let who = m.player(player)?.name();
    let text = format!("Serious Knock-out: {who} counts as a Casualty and recovers only on a 5+");
    m.emit(Event::GameLog(text))?;
    inflict_casualty(m, player, blame)
}
