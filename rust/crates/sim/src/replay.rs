use std::{collections::BTreeSet, io::Write as _, path::PathBuf, process::ExitCode};

use boundary::{Step, canonical, fnv1a, library, read_recording};
use domain::{
    commands::Command,
    engine::{Engine, Reply},
    events::Event,
    json::{Json, Record},
    legal::legal_actions,
    restore::{Rulebook, restore},
    service::CALLS,
    wire::Wire as _,
};

const SHOWN: usize = 14;

pub(crate) fn say(text: &str) {
    drop(writeln!(std::io::stdout(), "{text}"));
}

struct Difference {
    step: usize,
    what: String,
}

fn short(json: Option<&Json>) -> String {
    json.map_or_else(|| "missing".to_owned(), canonical).chars().take(160).collect()
}

fn keys<'a>(a: &'a Record, b: &'a Record) -> BTreeSet<&'a String> {
    a.keys().chain(b.keys()).collect()
}

fn compare(path: &str, wanted: Option<&Json>, found: Option<&Json>, out: &mut Vec<String>) {
    if wanted == found || out.len() >= SHOWN {
        return;
    }
    match (wanted, found) {
        (Some(Json::Record(a)), Some(Json::Record(b))) => {
            for key in keys(a, b) {
                compare(&format!("{path}.{key}"), a.get(key), b.get(key), out);
            }
        }
        (Some(Json::List(a)), Some(Json::List(b))) => {
            for place in 0..a.len().max(b.len()) {
                compare(&format!("{path}[{place}]"), a.get(place), b.get(place), out);
            }
        }
        _ => out.push(format!("    {path}: wanted {} found {}", short(wanted), short(found))),
    }
}

pub(crate) fn differences(label: &str, wanted: Option<&Json>, found: &Json) -> String {
    let Some(wanted) = wanted else {
        return format!("{label} differs, and this recording has no details");
    };
    let mut lines = vec![format!("{label} differs")];
    compare(label, Some(wanted), Some(found), &mut lines);
    lines.join("\n")
}

fn without_number(data: Json) -> Json {
    let Json::Record(mut record) = data else {
        return data;
    };
    if let Some(Json::Text(id)) = record.get_mut("presentationId") {
        *id = id.trim_end_matches(|letter: char| letter.is_ascii_digit()).trim_end_matches('-').to_owned();
    }
    Json::Record(record)
}

fn events_json(events: &[Event], engine: &Engine) -> Json {
    let names = engine.game.names();
    let one = |event: &Event| {
        let mut record = Record::from([("name".to_owned(), Json::Text(event.name().to_owned()))]);
        if let Some(data) = event.data(&names) {
            record.insert("data".to_owned(), without_number(data));
        }
        Json::Record(record)
    };
    Json::List(events.iter().map(one).collect())
}

fn check_reply(step: &Step, reply: &Reply) -> Result<(), String> {
    let wanted = step.reason.clone();
    if step.is_accepted == reply.refusal.is_none() && (step.is_accepted || wanted == reply.refusal) {
        return Ok(());
    }
    Err(format!("the answer differs: wanted {wanted:?}, found {:?}", reply.refusal))
}

fn check_step(engine: &mut Engine, step: &Step) -> Result<(), String> {
    let command = Command::from_json(&step.command, &engine.game.names())?;
    let reply = engine.execute(&command);
    check_reply(step, &reply)?;
    let events = events_json(&reply.events, engine);
    let state = engine.game.whole_state();
    if fnv1a(&canonical(&state)) != step.state_sum {
        let told = differences("events", step.events.as_ref(), &events);
        return Err(format!("{}\n{told}", differences("state", step.state.as_ref(), &state)));
    }
    if fnv1a(&canonical(&events)) != step.event_sum {
        return Err(differences("events", step.events.as_ref(), &events));
    }
    let legal = legal_actions(&engine.game).to_json(&engine.game.names());
    if fnv1a(&canonical(&legal)) != step.legal_sum {
        return Err(format!("legal actions differ: {}", canonical(&legal)));
    }
    Ok(())
}

fn replay(file: &PathBuf) -> Result<(usize, Option<Difference>), String> {
    let recording = read_recording(file)?;
    let game = restore(&recording.save, Rulebook { calls: &CALLS, library: library() })?;
    let mut engine = Engine::new(game);
    let state = engine.game.whole_state();
    if fnv1a(&canonical(&state)) != recording.first_sum {
        let what = differences("state", recording.first_state.as_ref(), &state);
        return Ok((recording.steps.len(), Some(Difference { step: 0, what })));
    }
    for (place, step) in recording.steps.iter().enumerate() {
        if let Err(what) = check_step(&mut engine, step) {
            let what = format!("{}\n{what}\n  faults {:?}", canonical(&step.command), engine.game.faults);
            return Ok((recording.steps.len(), Some(Difference { step: place + 1, what })));
        }
    }
    Ok((recording.steps.len(), None))
}

fn report(file: &PathBuf) -> bool {
    let name = file.file_stem().map(|name| name.to_string_lossy().into_owned()).unwrap_or_default();
    match replay(file) {
        Ok((steps, None)) => {
            say(&format!("same {name}: {steps} commands"));
            true
        }
        Ok((steps, Some(Difference { step, what }))) => {
            say(&format!("DIFFERENT {name}: command {step} of {steps}\n  {what}"));
            false
        }
        Err(problem) => {
            say(&format!("BROKEN {name}: {problem}"));
            false
        }
    }
}

pub(crate) fn replay_all(files: &[PathBuf]) -> ExitCode {
    let same = files.iter().filter(|file| report(file)).count();
    say(&format!("{same} of {} matches replay the same", files.len()));
    if same == files.len() { ExitCode::SUCCESS } else { ExitCode::FAILURE }
}
