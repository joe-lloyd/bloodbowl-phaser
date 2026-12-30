use alloc::{format, vec::Vec};

use crate::{
    controllers::foul_controller::{ArgueTheCall, resolve_argue_the_call},
    events::{
        Event, RefereeArgued, RefereeBribed, RefereeCall, RefereeCalled, RefereeCause,
        RefereeOutcome, RefereeVerdict, RerollUsed, SkillTriggered,
    },
    game::{Flow, Match},
    ids::{PlayerId, TeamId},
    inducements::bribes::{Bribe, offer_bribe},
    json::Json,
    rules::{
        player_location::{PlayerDestination, move_player_to_box},
        raise_dead::has_roster_rule,
    },
    state::questions::RerollSource,
};

const OUTCOME_SHOWN_MS: u32 = 8_000;
const BRIBERY: &str = "Bribery and Corruption";

pub fn resolve_send_off(
    m: &mut Match,
    player: PlayerId,
    cause: RefereeCause,
) -> Flow<RefereeVerdict> {
    let team = m.player(player)?.team;
    m.emit(Event::RefereeCall(RefereeCall::Called(RefereeCalled {
        player,
        team,
        cause,
    })))?;
    let (rolls, final_roll) = argue_the_call(m, player, team)?;
    let swayed = resolve_argue_the_call(final_roll) == ArgueTheCall::Swayed;
    m.emit(Event::RefereeCall(RefereeCall::Argued(RefereeArgued {
        player,
        team,
        cause,
        rolls,
        swayed,
    })))?;
    let text = if swayed {
        "Referee is swayed! Player returns to their square."
    } else {
        "Referee ignores the argument."
    };
    m.emit(Event::Notification(text.into()))?;
    let result = if swayed {
        RefereeVerdict::Swayed
    } else {
        try_bribe(m, player, cause)?
    };
    if result == RefereeVerdict::SentOff {
        move_player_to_box(m, player, PlayerDestination::SentOff)?;
        let text = format!("{} is removed from the pitch.", m.player(player)?.name());
        m.emit(Event::Notification(text))?;
    }
    let outcome = RefereeOutcome {
        player,
        team,
        cause,
        result,
        presentation_id: m.next_presentation("referee-call"),
    };
    m.emit(Event::RefereeCall(RefereeCall::Outcome(outcome)))?;
    m.await_presentation(OUTCOME_SHOWN_MS);
    Ok(result)
}

fn try_bribe(m: &mut Match, player: PlayerId, cause: RefereeCause) -> Flow<RefereeVerdict> {
    let team = m.player(player)?.team;
    let Some(Bribe { roll, works }) = offer_bribe(m, player)? else {
        return Ok(RefereeVerdict::SentOff);
    };
    m.emit(Event::RefereeCall(RefereeCall::Bribed(RefereeBribed {
        player,
        team,
        cause,
        roll,
        works,
    })))?;
    Ok(if works {
        RefereeVerdict::Bribed
    } else {
        RefereeVerdict::SentOff
    })
}

fn may_reroll_argument(m: &Match, team: TeamId) -> bool {
    let is_used = m
        .bribery_rerolls_used
        .iter()
        .flatten()
        .any(|used| *used == team);
    !is_used
        && m.find_team(team)
            .is_some_and(|team| has_roster_rule(m, team, BRIBERY))
}

fn argue_the_call(m: &mut Match, player: PlayerId, team: TeamId) -> Flow<(Vec<i32>, i32)> {
    m.emit(Event::Notification("Coach is Arguing the Call...".into()))?;
    let first = m.roll_d6("Argue the Call", Some(team))?;
    if first != 1 || !may_reroll_argument(m, team) {
        return Ok((Vec::from([first]), first));
    }
    m.bribery_rerolls_used.get_or_insert_default().push(team);
    m.emit(Event::SkillTriggered(SkillTriggered {
        player,
        skill: BRIBERY.into(),
        effect: "Bribery and Corruption: re-roll the Argue the Call 1".into(),
        outcome: None,
    }))?;
    let reroll = m.roll_d6("Argue the Call (re-roll)", Some(team))?;
    m.emit(Event::RerollUsed(RerollUsed {
        player,
        source: RerollSource::Skill,
        roll_kind: "argue-the-call".into(),
        skill: Some(BRIBERY.into()),
        before: Json::Whole(first.into()),
        after: Json::Whole(reroll.into()),
    }))?;
    Ok((Vec::from([first, reroll]), reroll))
}
