use alloc::{format, string::String, vec::Vec};

use domain::{
    events::{Event, KoRecoveryRolled, LogEntry, LogEntryCategory},
    json::Json,
    state::{kick::KickResolution, words::Phase},
};

use crate::show::{Show, on};

fn tell_recovery(show: &Show, rolled: &KoRecoveryRolled) {
    let game = show.seen();
    let player = game.find(rolled.player);
    let name = player.map_or("", |player| player.name());
    let (headline, detail) = if rolled.recovered {
        (
            format!("{name} recovers!"),
            "Shakes it off and returns to the Reserves.",
        )
    } else {
        (format!("{name} still out"), "Still out cold.")
    };
    show.tell(&Event::LogEntry(LogEntry {
        category: LogEntryCategory::Drive,
        headline,
        detail: Some(detail.into()),
        roll: Some(Json::Whole(rolled.roll.into())),
        team: player.map(|player| player.team),
    }));
}

fn tell_kickoff(show: &Show, result: &KickResolution) {
    let game = show.seen();
    let name = |team| {
        game.find_team(team)
            .map_or_else(String::new, |team| String::from(team.name()))
    };
    let effects: Vec<String> = result
        .outcome
        .per_team
        .iter()
        .flat_map(|(team, lines)| {
            let name = name(team);
            lines.iter().map(move |line| format!("{name}: {line}"))
        })
        .collect();
    let detail = if effects.is_empty() {
        result.meaning.clone()
    } else {
        format!("{} {}", result.meaning, effects.join("; "))
    };
    show.tell(&Event::LogEntry(LogEntry {
        category: LogEntryCategory::Kickoff,
        headline: result.event.word().into(),
        detail: Some(detail),
        roll: Some(Json::Whole(result.roll.into())),
        team: None,
    }));
}

pub(super) fn tell_notices(show: &Show) {
    let voice = show.clone();
    on!(show, Board, Event::KoRecoveryRolled(rolled) => tell_recovery(&voice, rolled));
    let voice = show.clone();
    on!(show, Handlers, Event::KickoffStarted => {
        voice.tell(&Event::Notification("KICKOFF!".into()));
    });
    let voice = show.clone();
    on!(show, Handlers, Event::KickoffResult(result) => tell_kickoff(&voice, result));
    let voice = show.clone();
    on!(show, Handlers, Event::TurnStarted(turn) => {
        if voice.seen().phase == Phase::Play {
            voice.tell(&Event::Notification(format!("Turn {}", turn.turn_number)));
        }
    });
}
