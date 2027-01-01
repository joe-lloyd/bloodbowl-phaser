use alloc::{
    format,
    string::{String, ToString as _},
    vec::Vec,
};

use crate::{
    game::{Flow, Match},
    kickoff::{
        kickoff_events::{Sides, is_interactive_kickoff_event, kickoff_event_owner},
        kickoff_tables::{has_table_meaning, kickoff_event_meaning, text_of},
    },
    state::kick::{KickoffEvent, KickoffOutcome},
    variants::Format,
};

static REVEAL: [(KickoffEvent, &str); 11] = [
    (KickoffEvent::GetTheRef, "Both teams gain a Bribe."),
    (KickoffEvent::TimeOut, "Both turn markers move by one."),
    (
        KickoffEvent::AlertDefence,
        "Next, a D3: the kicking coach may move that many Open players, plus one, one square each.",
    ),
    (
        KickoffEvent::HighKick,
        "The receiving coach may put one player under the ball if it lands in their half.",
    ),
    (
        KickoffEvent::CheeringFans,
        "Next, each team rolls a D6 and adds its Cheerleaders. The higher total gets an extra assist.",
    ),
    (
        KickoffEvent::BrilliantCoaching,
        "Next, each team rolls a D6 and adds its Assistant Coaches. The higher total gets a free re-roll.",
    ),
    (
        KickoffEvent::ChangingWeather,
        "Next, 2D6 on the Weather Table again.",
    ),
    (
        KickoffEvent::QuickSnap,
        "Next, a D3: the receiving coach may move that many Open players, plus one, one square each.",
    ),
    (
        KickoffEvent::Charge,
        "Next, a D3: the kicking coach may activate that many Open players, plus one, for free.",
    ),
    (
        KickoffEvent::DodgySnack,
        "Next, each team rolls a D6. The lower roll has a random player eat something bad.",
    ),
    (
        KickoffEvent::PitchInvasion,
        "Next, each team rolls a D6 and adds its Dedicated Fans. The lower total has a random player Stunned.",
    ),
];

fn rolls_for_its_result(event: KickoffEvent) -> bool {
    let is_told_by_the_reveal = matches!(
        event,
        KickoffEvent::GetTheRef
            | KickoffEvent::TimeOut
            | KickoffEvent::AlertDefence
            | KickoffEvent::HighKick
            | KickoffEvent::QuickSnap
            | KickoffEvent::Charge
    );
    !is_told_by_the_reveal && !is_interactive_kickoff_event(event)
}

fn reveal_of(format: &Format, event: KickoffEvent) -> &'static str {
    text_of(&REVEAL, event)
        .filter(|_| !has_table_meaning(format, event))
        .unwrap_or_else(|| kickoff_event_meaning(format, event))
}

fn favours_line(m: &Match, event: KickoffEvent, sides: Sides) -> Flow<String> {
    if event == KickoffEvent::GetTheRef {
        return Ok("Favours both teams.".into());
    }
    if event == KickoffEvent::HighKick {
        return Ok(format!(
            "Favours {} if the landing square is eligible.",
            m.team(sides.receiving)?.name()
        ));
    }
    if !is_interactive_kickoff_event(event) {
        return Ok("Favours neither team.".into());
    }
    let owner = kickoff_event_owner(event, sides)?;
    Ok(format!("Favours {}.", m.team(owner)?.name()))
}

pub fn kickoff_reveal_line(m: &Match, event: KickoffEvent, sides: Sides) -> Flow<String> {
    let reveal = reveal_of(&m.format, event);
    if rolls_for_its_result(event) {
        return Ok(reveal.into());
    }
    Ok(format!("{reveal} {}", favours_line(m, event, sides)?))
}

fn effect_lines(m: &Match, outcome: &KickoffOutcome, sides: Sides) -> Vec<String> {
    let mut lines = Vec::new();
    for team in sides
        .both()
        .into_iter()
        .filter_map(|team| m.find_team(team))
    {
        let effects = outcome.per_team.get(team.id).into_iter().flatten();
        lines.extend(effects.map(|effect| format!("{}: {effect}", team.name())));
    }
    lines
}

#[must_use]
pub fn kickoff_outcome_line(m: &Match, outcome: &KickoffOutcome, sides: Sides) -> Option<String> {
    if !rolls_for_its_result(outcome.event) {
        return None;
    }
    if outcome.event == KickoffEvent::ChangingWeather {
        return outcome.per_team.get(sides.kicking)?.first().cloned();
    }
    let lines = effect_lines(m, outcome, sides);
    if !lines.is_empty() {
        return Some(lines.join(" · "));
    }
    let is_contest = matches!(
        outcome.event,
        KickoffEvent::BrilliantCoaching | KickoffEvent::CheeringFans | KickoffEvent::Samba
    );
    let nobody = if is_contest {
        "A tie: nobody gains a re-roll."
    } else {
        "Nobody is affected."
    };
    Some(nobody.to_string())
}
