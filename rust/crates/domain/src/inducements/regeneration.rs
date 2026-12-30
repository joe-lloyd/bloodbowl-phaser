use alloc::format;

use crate::{
    events::{Event, RerollUsed, SkillTriggered},
    game::{Flow, Match},
    ids::{PlayerId, TeamId},
    inducements::inventory::spend_inducement,
    json::Json,
    skill::Skill,
    state::{inducements::Inducement, questions::RerollSource},
};

const REGENERATION_REROLLS: [Inducement; 2] =
    [Inducement::MortuaryAssistant, Inducement::PlagueDoctor];
const REGENERATES_ON: i32 = 4;

fn spend_helper(m: &mut Match, team: TeamId) -> Flow<Option<Inducement>> {
    for helper in REGENERATION_REROLLS {
        if spend_inducement(m, team, helper)? {
            return Ok(Some(helper));
        }
    }
    Ok(None)
}

pub fn reroll_failed_regeneration(
    m: &mut Match,
    player: PlayerId,
    failed_roll: Option<i32>,
) -> Flow<bool> {
    let hurt = m.player(player)?;
    let team = hurt.team;
    if !hurt.has(Skill::Regeneration) {
        return Ok(false);
    }
    let Some(helper) = spend_helper(m, team)? else {
        return Ok(false);
    };
    let roll = m.roll_d6(&format!("Regeneration re-roll ({helper})"), Some(team))?;
    if let Some(failed) = failed_roll {
        m.emit(Event::RerollUsed(RerollUsed {
            player,
            source: RerollSource::Skill,
            roll_kind: "regeneration".into(),
            skill: Some(helper.word().into()),
            before: Json::Whole(failed.into()),
            after: Json::Whole(roll.into()),
        }))?;
    }
    let is_regenerated = roll >= REGENERATES_ON;
    let ending = if is_regenerated {
        " — the casualty is ignored"
    } else {
        ""
    };
    let effect = format!("{helper} re-rolls Regeneration: {roll}{ending}");
    m.emit(Event::SkillTriggered(SkillTriggered::of(
        player,
        Skill::Regeneration,
        effect,
    )))?;
    Ok(is_regenerated)
}
