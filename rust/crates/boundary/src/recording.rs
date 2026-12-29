use std::path::Path;

use domain::json::Json;

use crate::text::parse;

pub struct Decision {
    pub team: String,
    pub count: usize,
    pub sum: String,
    pub index: usize,
    pub candidates: Option<Json>,
}

pub struct Step {
    pub command: Json,
    pub is_accepted: bool,
    pub reason: Option<String>,
    pub state_sum: String,
    pub event_sum: String,
    pub legal_sum: String,
    pub state: Option<Json>,
    pub events: Option<Json>,
    pub decision: Option<Decision>,
}

pub struct Recording {
    pub save: Json,
    pub first_sum: String,
    pub first_state: Option<Json>,
    pub steps: Vec<Step>,
}

fn text_at(json: &Json, key: &str) -> Result<String, String> {
    json.get(key).and_then(Json::text).map(str::to_owned).ok_or_else(|| format!("a recorded line has no {key}"))
}

fn count_at(json: &Json, key: &str) -> Result<usize, String> {
    let count = match json.get(key) {
        Some(Json::Whole(count)) => usize::try_from(*count).ok(),
        _ => None,
    };
    count.ok_or_else(|| format!("a recorded decision has no {key}"))
}

fn decision(json: &Json) -> Result<Decision, String> {
    Ok(Decision {
        team: text_at(json, "team")?,
        count: count_at(json, "count")?,
        sum: text_at(json, "sum")?,
        index: count_at(json, "index")?,
        candidates: json.get("candidates").cloned(),
    })
}

fn step(line: &str) -> Result<Step, String> {
    let json = parse(line)?;
    Ok(Step {
        command: json.get("c").cloned().ok_or("a recorded line has no command")?,
        is_accepted: json.get("ok") == Some(&Json::Flag(true)),
        reason: text_at(&json, "r").ok(),
        state_sum: text_at(&json, "s")?,
        event_sum: text_at(&json, "e")?,
        legal_sum: text_at(&json, "l")?,
        state: json.get("state").cloned(),
        events: json.get("events").cloned(),
        decision: json.get("d").map(decision).transpose()?,
    })
}

pub fn read_recording(file: &Path) -> Result<Recording, String> {
    let text = std::fs::read_to_string(file).map_err(|error| format!("{}: {error}", file.display()))?;
    let mut lines = text.lines();
    let first = parse(lines.next().ok_or("the recording is empty")?)?;
    Ok(Recording {
        save: first.get("save").cloned().ok_or("the recording has no save")?,
        first_sum: text_at(&first, "s")?,
        first_state: first.get("state").cloned(),
        steps: lines.map(step).collect::<Result<_, _>>()?,
    })
}

pub struct Probe {
    pub at: usize,
    pub sum: String,
    pub probe: Json,
}

fn probe(line: &str) -> Result<Probe, String> {
    let json = parse(line)?;
    Ok(Probe {
        at: count_at(&json, "at")?,
        sum: text_at(&json, "sum")?,
        probe: json.get("probe").cloned().ok_or("a probe has no details")?,
    })
}

pub fn read_probes(file: &Path) -> Result<Vec<Probe>, String> {
    let text = std::fs::read_to_string(file).map_err(|error| format!("{}: {error}", file.display()))?;
    text.lines().filter(|line| !line.is_empty()).map(probe).collect()
}
