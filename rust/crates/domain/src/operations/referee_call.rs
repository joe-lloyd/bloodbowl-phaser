use alloc::{format, vec::Vec};

use crate::{
    controllers::foul_controller::{ArgueTheCall, resolve_argue_the_call},
    events::{
        Event, RefereeArgued, RefereeBribed, RefereeCall, RefereeCause, RefereeOutcome,
        RefereeScene, RefereeVerdict, RerollUsed, SkillTriggered,
    },
    game::{Flow, Match},
    ids::{PlayerId, TeamId},
    inducements::{
        bribes::{Bribe, pay_bribe, wants_to_bribe},
        match_inducements::ask_plain_reaction,
    },
    json::Json,
    rules::{
        player_location::{PlayerDestination, move_player_to_box},
        raise_dead::has_roster_rule,
    },
    state::questions::{ReactionQuestion, RerollSource},
};

pub const ARGUE_DECISION: &str = "Argue the Call";

const SCENE_SHOWN_MS: u32 = 15_000;
const BRIBERY: &str = "Bribery and Corruption";

#[derive(Clone, Copy)]
struct Accused {
    player: PlayerId,
    team: TeamId,
    cause: RefereeCause,
}

impl Accused {
    fn show(self, m: &mut Match, step: impl FnOnce(RefereeScene) -> RefereeCall) -> Flow {
        let Self {
            player,
            team,
            cause,
        } = self;
        let presentation_id = m.next_presentation("referee-call");
        m.emit(Event::RefereeCall(step(RefereeScene {
            player,
            team,
            cause,
            presentation_id,
        })))?;
        m.await_presentation(SCENE_SHOWN_MS);
        Ok(())
    }
}

pub fn resolve_send_off(
    m: &mut Match,
    player: PlayerId,
    cause: RefereeCause,
) -> Flow<RefereeVerdict> {
    let accused = Accused {
        player,
        team: m.player(player)?.team,
        cause,
    };
    accused.show(m, RefereeCall::Called)?;
    let result = if argue_the_call(m, accused)? == ArgueTheCall::Swayed {
        RefereeVerdict::Swayed
    } else {
        try_bribe(m, accused)?
    };
    if result == RefereeVerdict::SentOff {
        move_player_to_box(m, player, PlayerDestination::SentOff)?;
        let text = format!("{} is removed from the pitch.", m.player(player)?.name());
        m.emit(Event::Notification(text))?;
    }
    accused.show(m, |scene| {
        RefereeCall::Outcome(RefereeOutcome {
            player: scene.player,
            team: scene.team,
            cause: scene.cause,
            result,
            presentation_id: scene.presentation_id,
        })
    })?;
    Ok(result)
}

fn argue_the_call(m: &mut Match, accused: Accused) -> Flow<ArgueTheCall> {
    if !wants_to_argue(m, accused)? {
        return Ok(ArgueTheCall::Stay);
    }
    m.emit(Event::Notification("Coach is Arguing the Call...".into()))?;
    accused.show(m, RefereeCall::Arguing)?;
    let (rolls, final_roll) = roll_argument(m, accused)?;
    let result = resolve_argue_the_call(final_roll);
    let swayed = result == ArgueTheCall::Swayed;
    let text = if swayed {
        "Referee is swayed! Player returns to their square."
    } else {
        "Referee ignores the argument."
    };
    m.emit(Event::Notification(text.into()))?;
    accused.show(m, |scene| {
        RefereeCall::Argued(RefereeArgued {
            player: scene.player,
            team: scene.team,
            cause: scene.cause,
            rolls,
            swayed,
            presentation_id: scene.presentation_id,
        })
    })?;
    Ok(result)
}

fn wants_to_argue(m: &mut Match, Accused { player, team, .. }: Accused) -> Flow<bool> {
    let name = m.player(player)?.card.name.clone();
    ask_plain_reaction(
        m,
        ReactionQuestion {
            player,
            chooser: team,
            skill: ARGUE_DECISION.into(),
            prompt: format!(
                "{name} is being Sent-off. Argue the Call? A 5+ changes the referee's mind."
            ),
            opponent: None,
            after_push: None,
            square: None,
            scatter: None,
        },
    )
}

fn try_bribe(m: &mut Match, accused: Accused) -> Flow<RefereeVerdict> {
    if !wants_to_bribe(m, accused.player)? {
        return Ok(RefereeVerdict::SentOff);
    }
    accused.show(m, RefereeCall::Bribing)?;
    let Bribe { roll, works } = pay_bribe(m, accused.player)?;
    accused.show(m, |scene| {
        RefereeCall::Bribed(RefereeBribed {
            player: scene.player,
            team: scene.team,
            cause: scene.cause,
            roll,
            works,
            presentation_id: scene.presentation_id,
        })
    })?;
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

fn roll_argument(m: &mut Match, Accused { player, team, .. }: Accused) -> Flow<(Vec<i32>, i32)> {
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
