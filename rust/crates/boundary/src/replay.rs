use domain::{
    commands::Command,
    engine::{Engine, Reply},
    events::Event,
    game::{Halt, Match, Rulebook},
    ids::{PlayerId, TeamId},
    json::{Json, Record},
    legal::{legal_actions, legal_actions_for},
    managers::ball_manager::RehearsedKick,
    new_match::{NewMatch, new_match},
    progression::match_stats::summary,
    restore::{restore, restore_pending},
    scenario::{Scenario, apply_scenario},
    service::CALLS,
    setup::saved_formation::{
        SavedSquare, default_squares, field_saved_formation, is_built_in, squares_to_save,
    },
    square::Square,
    state::{kick::Rehearsal, player::Player, words::Weather},
    validators::{
        movement_validator::{FindPathArgs, find_path},
        setup_validator::get_setup_zone,
    },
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
    Rulebook {
        calls: &CALLS,
        library: library(),
    }
}

fn sum_of(json: &Json) -> String {
    fnv1a(&canonical(json))
}

fn field<T: Wire>(json: &Json, key: &str, names: &Names) -> Result<T, String> {
    T::from_json(json.get(key).unwrap_or(&Json::Null), names)
        .map_err(|problem| format!("{key}: {problem}"))
}

fn saved_at(save: &Json) -> Result<i64, String> {
    field(save, "savedAt", &Names::default())
}

fn started(start: &Json) -> Result<Engine, String> {
    let names = Names::default();
    let mut game = new_match(&NewMatch::from_json(start, &names)?, rulebook())?;
    if start.get("scenario").is_some() {
        let scenario: Scenario = field(start, "scenario", &names)?;
        apply_scenario(&mut game, &scenario).map_err(fault_text)?;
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
    if found == wanted {
        Ok(())
    } else {
        Err(differences("save", Some(wanted), found))
    }
}

fn check_save(engine: &Engine, wanted: &Json) -> Result<(), String> {
    same_save(wanted, &engine.game.match_save(saved_at(wanted)?)?)
}

fn as_loaded(json: &Json) -> Json {
    match json {
        Json::List(items) => Json::List(items.iter().map(as_loaded).collect()),
        Json::Record(record) => {
            let is_told =
                |(key, value): &(&String, &Json)| *key != "conditions" || value.list() != Some(&[]);
            let told = record.iter().filter(is_told);
            Json::Record(
                told.map(|(key, value)| (key.clone(), as_loaded(value)))
                    .collect(),
            )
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
        return Err(differences(
            "first state",
            recording.first_state.as_ref(),
            &state,
        ));
    }
    Ok(())
}

fn without_number(data: Json) -> Json {
    let Json::Record(mut record) = data else {
        return data;
    };
    if let Some(Json::Text(id)) = record.get_mut("presentationId") {
        *id = id
            .trim_end_matches(|letter: char| letter.is_ascii_digit())
            .trim_end_matches('-')
            .to_owned();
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
    Ok(RehearsedKick {
        kicking_team,
        landing,
        rehearsal: Rehearsal::from_json(json, names)?,
    })
}

fn same(what: &str, wanted: Option<&Json>, found: &Json) -> Result<(), String> {
    if wanted == Some(found) {
        Ok(())
    } else {
        Err(differences(what, wanted, found))
    }
}

fn fault_text(halt: Halt) -> String {
    match halt {
        Halt::Fault(reason) => reason,
        Halt::Unanswered => "the engine waits for an answer".to_owned(),
    }
}

fn check_formation(game: &Match, json: &Json) -> Result<(), String> {
    let names = game.names();
    let team: TeamId = field(json, "teamId", &names)?;
    let frame = game.frame(team).map_err(fault_text)?;
    let saved: Vec<SavedSquare> = field(json, "saved", &names)?;
    let title: String = field(json, "named", &names)?;
    let fielded = field_saved_formation(game, team, &saved).map_err(fault_text)?;
    same("fielded", json.get("positions"), &fielded.to_json(&names))?;
    same(
        "to save",
        json.get("toSave"),
        &squares_to_save(game, team).to_json(&names),
    )?;
    same(
        "defaults",
        json.get("defaults"),
        &default_squares(&game.format, frame).to_json(&names),
    )?;
    same(
        "zone",
        json.get("zone"),
        &get_setup_zone(&game.format, frame).to_json(&names),
    )?;
    same(
        "built in",
        json.get("isBuiltIn"),
        &Json::Flag(is_built_in(&title)),
    )
}

fn check_path(game: &Match, json: &Json) -> Result<(), String> {
    let names = game.names();
    let player = game
        .player(field(json, "playerId", &names)?)
        .map_err(fault_text)?;
    let opponents: Vec<&Player> = game
        .opponents_of(player.team)
        .filter(|other| other.at.is_some())
        .collect();
    let teammates: Vec<&Player> = game.teammates_of(player.id).collect();
    let args = FindPathArgs {
        player,
        target: field(json, "target", &names)?,
        opponents: &opponents,
        teammates: &teammates,
        movement_used: field(json, "movementUsed", &names)?,
    };
    let found = find_path(&game.format, args);
    let rolled = json
        .get("rolls")
        .and_then(Json::list)
        .map_or(0, <[Json]>::len);
    same("valid", json.get("valid"), &Json::Flag(found.valid))?;
    same("path", json.get("path"), &found.path.to_json(&names))?;
    same("cost", json.get("cost"), &found.cost.to_json(&names))?;
    if rolled == found.rolls.len() {
        Ok(())
    } else {
        Err(format!("{rolled} rolls wanted, found {:?}", found.rolls))
    }
}

fn check_legal(game: &Match, json: &Json) -> Result<(), String> {
    let names = game.names();
    let focus: PlayerId = field(json, "playerId", &names)?;
    let legal = legal_actions_for(game, focus).to_json(&names);
    same(
        "legal actions",
        json.get("sum"),
        &Json::Text(sum_of(&legal)),
    )
}

fn check_question(game: &Match, (deed, json): (&str, &Json)) -> Result<(), String> {
    match deed {
        "formation" => check_formation(game, json),
        "path" => check_path(game, json),
        "legal" => check_legal(game, json),
        "summary" => same("summary", Some(json), &summary(game).to_json(&game.names())),
        other => Err(format!("unknown deed {other}")),
    }
}

fn resynced(engine: &Engine, state: &Json) -> Result<Engine, String> {
    same("online state", Some(state), &engine.game.online_state())?;
    let game = restore(state, rulebook())?;
    let pending = restore_pending(state, &game)?;
    Ok(Engine::resynced(game, pending))
}

fn replaced(engine: &Engine, (deed, json): (&str, &Json)) -> Result<Option<Engine>, String> {
    match deed {
        "load" => reloaded(json).map(Some),
        "reload" => {
            check_save(engine, json)?;
            reloaded(json).map(Some)
        }
        "resync" => resynced(engine, json).map(Some),
        _ => Ok(None),
    }
}

fn act(engine: &mut Engine, step: &Step) -> Result<Reply, String> {
    let (json, names) = (&step.command, engine.game.names());
    let Some(deed) = step.deed.as_deref() else {
        return Ok(engine.execute(&Command::from_json(json, &names)?));
    };
    if let Some(next) = replaced(engine, (deed, json))? {
        *engine = next;
        return Ok(Reply::default());
    }
    match deed {
        "begin" => Ok(engine.begin_match()),
        "hold" => Ok(engine.hold_inducements(field(json, "inventory", &names)?)),
        "rehearse" => Ok(engine.rehearse_kickoff_event(rehearsed(json, &names)?)),
        "spp" => Ok(engine.apply_spp(field(json, "concedingTeamId", &names)?)),
        "dice" => {
            engine.game.dice.reseed(field(json, "currentSeed", &names)?);
            Ok(Reply::default())
        }
        _ => check_question(&engine.game, (deed, json)).map(|()| Reply::default()),
    }
}

fn check_reply(step: &Step, reply: &Reply) -> Result<(), String> {
    let wanted = step.reason.clone();
    if step.is_accepted == reply.refusal.is_none() && (step.is_accepted || wanted == reply.refusal)
    {
        return Ok(());
    }
    Err(format!(
        "the answer differs: wanted {wanted:?}, found {:?}",
        reply.refusal
    ))
}

fn check_rest(engine: &Engine, step: &Step) -> Result<(), String> {
    let Some(wanted) = &step.save_sum else {
        return Ok(());
    };
    if step.is_suspended != engine.is_suspended() {
        return Err(format!(
            "wanted suspended {}, found {}",
            step.is_suspended,
            engine.is_suspended()
        ));
    }
    if !engine.is_at_rest() {
        return if wanted == NOT_AT_REST {
            Ok(())
        } else {
            Err("the match is not at rest".to_owned())
        };
    }
    let save = engine.game.match_save(0)?;
    if sum_of(&save) == *wanted {
        Ok(())
    } else {
        Err(differences("resting save", step.saved.as_ref(), &save))
    }
}

fn check_outcome(engine: &Engine, step: &Step, reply: &Reply) -> Result<(), String> {
    check_reply(step, reply)?;
    let names = engine.game.names();
    let events = events_json(&reply.events, &names);
    let state = engine.game.whole_state();
    if sum_of(&state) != step.state_sum {
        let told = differences("events", step.events.as_ref(), &events);
        return Err(format!(
            "{}\n{told}",
            differences("state", step.state.as_ref(), &state)
        ));
    }
    if sum_of(&events) != step.event_sum {
        return Err(differences("events", step.events.as_ref(), &events));
    }
    let legal = legal_actions(&engine.game).to_json(&names);
    if sum_of(&legal) != step.legal_sum {
        return Err(differences("legal actions", step.legal.as_ref(), &legal));
    }
    check_rest(engine, step)
}

pub fn replay(
    recording: &Recording,
    mut watch: impl FnMut(&Engine, &Step, &Reply),
) -> Result<(), Difference> {
    let mut engine = opened(recording).map_err(|what| Difference { step: 0, what })?;
    for (place, step) in recording.steps.iter().enumerate() {
        let told = |what: String| {
            let deed = step.deed.as_deref().unwrap_or("command");
            Difference {
                step: place + 1,
                what: format!("{deed} {}\n{what}", canonical(&step.command)),
            }
        };
        let reply = act(&mut engine, step).map_err(told)?;
        watch(&engine, step, &reply);
        let outcome = check_outcome(&engine, step, &reply);
        outcome.map_err(|what| told(format!("{what}\n  faults {:?}", engine.game.faults)))?;
    }
    Ok(())
}
