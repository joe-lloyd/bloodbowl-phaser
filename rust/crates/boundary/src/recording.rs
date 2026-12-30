use std::{path::Path, process::Command};

use domain::json::Json;

use crate::text::parse;

pub struct Decision {
    pub team: String,
    pub count: usize,
    pub sum: String,
    pub index: usize,
    pub drawn: usize,
    pub note: Option<String>,
    pub candidates: Option<Json>,
}

pub struct Step {
    pub command: Json,
    pub deed: Option<String>,
    pub is_accepted: bool,
    pub reason: Option<String>,
    pub state_sum: String,
    pub event_sum: String,
    pub legal_sum: String,
    pub save_sum: Option<String>,
    pub is_suspended: bool,
    pub state: Option<Json>,
    pub saved: Option<Json>,
    pub legal: Option<Json>,
    pub events: Option<Json>,
    pub decision: Option<Decision>,
}

pub struct Recording {
    pub start: Option<Json>,
    pub save: Json,
    pub first_sum: String,
    pub first_state: Option<Json>,
    pub steps: Vec<Step>,
}

fn text_at(json: &Json, key: &str) -> Result<String, String> {
    json.get(key)
        .and_then(Json::text)
        .map(str::to_owned)
        .ok_or_else(|| format!("a recorded line has no {key}"))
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
        drawn: count_at(json, "drawn")?,
        note: text_at(json, "note").ok(),
        candidates: json.get("candidates").cloned(),
    })
}

fn step(line: &str) -> Result<Step, String> {
    let json = parse(line)?;
    Ok(Step {
        command: json
            .get("c")
            .cloned()
            .ok_or("a recorded line has no command")?,
        deed: text_at(&json, "do").ok(),
        is_accepted: json.get("ok") == Some(&Json::Flag(true)),
        reason: text_at(&json, "r").ok(),
        state_sum: text_at(&json, "s")?,
        event_sum: text_at(&json, "e")?,
        legal_sum: text_at(&json, "l")?,
        save_sum: text_at(&json, "m").ok(),
        is_suspended: json.get("u") == Some(&Json::Flag(true)),
        state: json.get("state").cloned(),
        saved: json.get("saved").cloned(),
        legal: json.get("legal").cloned(),
        events: json.get("events").cloned(),
        decision: json.get("d").map(decision).transpose()?,
    })
}

fn told<E: std::fmt::Display>(file: &Path) -> impl Fn(E) -> String {
    move |error| format!("{}: {error}", file.display())
}

fn unpacked(file: &Path) -> Result<String, String> {
    let output = Command::new("gzip")
        .args(["--decompress", "--stdout"])
        .arg(file)
        .output()
        .map_err(told(file))?;
    if !output.status.success() {
        return Err(told(file)(String::from_utf8_lossy(&output.stderr)));
    }
    String::from_utf8(output.stdout).map_err(told(file))
}

fn text_of(file: &Path) -> Result<String, String> {
    if file.extension().is_some_and(|extension| extension == "gz") {
        return unpacked(file);
    }
    std::fs::read_to_string(file).map_err(told(file))
}

pub fn recordings_in(folder: &Path) -> Result<Vec<std::path::PathBuf>, String> {
    let entries = std::fs::read_dir(folder).map_err(told(folder))?;
    let files: Result<Vec<_>, _> = entries
        .map(|entry| entry.map(|entry| entry.path()))
        .collect();
    let mut files = files.map_err(told(folder))?;
    files.retain(|file| file.to_string_lossy().contains(".jsonl"));
    files.sort();
    Ok(files)
}

pub fn read_recording(file: &Path) -> Result<Recording, String> {
    let text = text_of(file)?;
    let mut lines = text.lines();
    let first = parse(lines.next().ok_or("the recording is empty")?)?;
    Ok(Recording {
        start: first.get("start").cloned(),
        save: first
            .get("save")
            .cloned()
            .ok_or("the recording has no save")?,
        first_sum: text_at(&first, "s")?,
        first_state: first.get("state").cloned(),
        steps: lines.map(step).collect::<Result<_, _>>()?,
    })
}

pub struct Probe {
    pub at: usize,
    pub sum: String,
    pub probe: Option<Json>,
}

fn probe(line: &str) -> Result<Probe, String> {
    let json = parse(line)?;
    Ok(Probe {
        at: count_at(&json, "at")?,
        sum: text_at(&json, "sum")?,
        probe: json.get("probe").cloned(),
    })
}

pub fn read_probes(file: &Path) -> Result<Vec<Probe>, String> {
    text_of(file)?
        .lines()
        .filter(|line| !line.is_empty())
        .map(probe)
        .collect()
}
