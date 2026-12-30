use domain::{
    commands::Command,
    engine::{Engine, Reply},
    events::Event,
    game::{Match, Rulebook},
    ids::TeamId,
    json::{Json, Record},
    legal::legal_actions,
    managers::ball_manager::RehearsedKick,
    new_match::{NewMatch, new_match},
    progression::match_stats::summary,
    restore::{restore, restore_pending},
    scenario::{Scenario, apply_scenario},
    service::CALLS,
    setup::saved_formation::{SavedSquare, field_saved_formation},
    square::Square,
    state::{kick::Rehearsal, words::Weather},
    wire::{Names, Wire},
};

use crate::{
    differences::differences,
    library::library,
    recording::{Recording, Step},
    text::{canonical, fnv1a},
};

const NOT_AT_REST: &str = "-";

pub struct Difference {
    pub step: usize,
    pub what: String,
}

fn rulebook() -> Rulebook {
    Rulebook { calls: &CALLS, library: library() }
}

fn sum_of(json: &Json) -> String {
    fnv1a(&canonical(json))
}

fn field<T: Wire>(json: &Json, key: &str, names: &Names) -> Result<T, String> {
    T::from_json(json.get(key).unwrap_or(&Json::Null), names).map_err(|problem| format!("{key}: {problem}"))
}

fn saved_at(save: &Json) -> Result<i64, String> {
    field(save, "savedAt", &Names::default())
}

fn started(start: &Json) -> Result<Engine, String> {
    let names = Names::default();
    let mut game = new_match(&NewMatch::from_json(start, &names)?, rulebook())?;
    if start.get("scenario").is_some() {
        let scenario: Scenario = field(start, "scenario", &names)?;
        apply_scenario(&mut game, &scenario).map_err(|halt| format!("{halt:?}"))?;
    }
    if let Some(weather) = field::<Option<Weather>>(start, "weather", &names)? {
        game.weather = weather;
    }
    game.forecast = field(start, "forecast", &names)?;
    Ok(Engine::new(game))
}

fn reloaded(save: &Json) -> Result<Engine, String> {
    Ok(Engine::new(restore(save, rulebook())?))
}

fn same_save(wanted: &Json, found: &Json) -> Result<(), String> {
    if found == wanted { Ok(()) } else { Err(differences("save", Some(wanted), found)) }
}

fn check_save(engine: &Engine, wanted: &Json) -> Result<(), String> {
    same_save(wanted, &engine.game.match_save(saved_at(wanted)?)?)
}

fn as_loaded(json: &Json) -> Json {
    match json {
        Json::List(items) => Json::List(items.iter().map(as_loaded).collect()),
        Json::Record(record) => {
            let is_told = |(key, value): &(&String, &Json)| *key != "conditions" || value.list() != Some(&[]);
            let told = record.iter().filter(is_told);
            Json::Record(told.map(|(key, value)| (key.clone(), as_loaded(value))).collect())
        }
        Json::Null | Json::Flag(_) | Json::Whole(_) | Json::Real(_) | Json::Text(_) => json.clone(),
    }
}

fn opened(recording: &Recording) -> Result<Engine, String> {
    let Some(start) = &recording.start else {
        let engine = reloaded(&recording.save)?;
        check_first_state(&engine, recording)?;
        let written = engine.game.match_save(saved_at(&recording.save)?)?;
        same_save(&as_loaded(&recording.save), &as_loaded(&written))?;
        return Ok(engine);
    };
    let engine = started(start)?;
    check_first_state(&engine, recording)?;
    check_save(&engine, &recording.save)?;
    Ok(engine)
}

fn check_first_state(engine: &Engine, recording: &Recording) -> Result<(), String> {
    let state = engine.game.whole_state();
    if sum_of(&state) != recording.first_sum {
        return Err(differences("first state", recording.first_state.as_ref(), &state));
    }
    Ok(())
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

#[must_use]
pub fn events_json(events: &[Event], names: &Names) -> Json {
    let one = |event: &Event| {
        let mut record = Record::from([("name".to_owned(), Json::Text(event.name().to_owned()))]);
        if let Some(data) = event.data(names) {
            record.insert("data".to_owned(), without_number(data));
        }
        Json::Record(record)
    };
    Json::List(events.iter().map(one).collect())
}

fn rehearsed(json: &Json, names: &Names) -> Result<RehearsedKick, String> {
    let landing: Square = field(json, "landing", names)?;
    let kicking_team: TeamId = field(json, "kickingTeamId", names)?;
    Ok(RehearsedKick { kicking_team, landing, rehearsal: Rehearsal::from_json(json, names)? })
}

fn check_formation(game: &Match, json: &Json) -> Result<(), String> {
    let names = game.names();
    let saved: Vec<SavedSquare> = field(json, "saved", &names)?;
    let team: TeamId = field(json, "teamId", &names)?;
    let fielded = field_saved_formation(game, team, &saved).map_err(|halt| format!("{halt:?}"))?;
    let found = fielded.to_json(&names);
    let wanted = json.get("positions");
    if wanted == Some(&found) { Ok(()) } else { Err(differences("formation", wanted, &found)) }
}

fn check_summary(game: &Match, wanted: &Json) -> Result<(), String> {
    let found = summary(game).to_json(&game.names());
    if found == *wanted { Ok(()) } else { Err(differences("summary", Some(wanted), &found)) }
}

fn act(engine: &mut Engine, step: &Step) -> Result<Reply, String> {
    let (json, names) = (&step.command, engine.game.names());
    match step.deed.as_deref() {
        None => return Ok(engine.execute(&Command::from_json(json, &names)?)),
        Some("begin") => return Ok(engine.begin_match()),
        Some("hold") => return Ok(engine.hold_inducements(field(json, "inventory", &names)?)),
        Some("rehearse") => return Ok(engine.rehearse_kickoff_event(rehearsed(json, &names)?)),
        Some("spp") => return Ok(engine.apply_spp(field(json, "concedingTeamId", &names)?)),
        Some("summary") => check_summary(&engine.game, json)?,
        Some("formation") => check_formation(&engine.game, json)?,
        Some("reload") => {
            check_save(engine, json)?;
            *engine = reloaded(json)?;
        }
        Some("load") => *engine = reloaded(json)?,
        Some("dice") => engine.game.dice.reseed(field(json, "currentSeed", &names)?),
        Some("resync") => {
            let game = restore(json, rulebook())?;
            let pending = restore_pending(json, &game)?;
            *engine = Engine::resynced(game, pending);
        }
        Some(other) => return Err(format!("unknown deed {other}")),
    }
    Ok(Reply::default())
}

fn check_reply(step: &Step, reply: &Reply) -> Result<(), String> {
    let wanted = step.reason.clone();
    if step.is_accepted == reply.refusal.is_none() && (step.is_accepted || wanted == reply.refusal) {
        return Ok(());
    }
    Err(format!("the answer differs: wanted {wanted:?}, found {:?}", reply.refusal))
}

fn resting_sum(engine: &Engine) -> Result<String, String> {
    if engine.is_at_rest() { Ok(sum_of(&engine.game.match_save(0)?)) } else { Ok(NOT_AT_REST.to_owned()) }
}

fn check_outcome(engine: &Engine, step: &Step, reply: &Reply) -> Result<(), String> {
    check_reply(step, reply)?;
    let names = engine.game.names();
    let events = events_json(&reply.events, &names);
    let state = engine.game.whole_state();
    if sum_of(&state) != step.state_sum {
        let told = differences("events", step.events.as_ref(), &events);
        return Err(format!("{}\n{told}", differences("state", step.state.as_ref(), &state)));
    }
    if sum_of(&events) != step.event_sum {
        return Err(differences("events", step.events.as_ref(), &events));
    }
    let legal = legal_actions(&engine.game).to_json(&names);
    if sum_of(&legal) != step.legal_sum {
        return Err(format!("legal actions differ: {}", canonical(&legal)));
    }
    let resting = resting_sum(engine)?;
    match &step.save_sum {
        Some(wanted) if *wanted != resting => Err(format!("the save differs: wanted {wanted}, found {resting}")),
        Some(_) | None => Ok(()),
    }
}

pub fn replay(recording: &Recording, mut watch: impl FnMut(&Engine, &Step, &Reply)) -> Result<(), Difference> {
    let mut engine = opened(recording).map_err(|what| Difference { step: 0, what })?;
    for (place, step) in recording.steps.iter().enumerate() {
        let told = |what: String| {
            let deed = step.deed.as_deref().unwrap_or("command");
            Difference { step: place + 1, what: format!("{deed} {}\n{what}", canonical(&step.command)) }
        };
        let reply = act(&mut engine, step).map_err(told)?;
        watch(&engine, step, &reply);
        let outcome = check_outcome(&engine, step, &reply);
        outcome.map_err(|what| told(format!("{what}\n  faults {:?}", engine.game.faults)))?;
    }
    Ok(())
}
