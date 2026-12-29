use std::collections::{BTreeMap, BTreeSet};

use crate::{
    finding::say,
    tools::{self, command},
};

const PROVE: &str = "cargo kani autoharness -Z autoharness --package domain --output-format=terse";
const LOOP: &str = "unwinding assertion";

#[derive(Default)]
struct Outcome {
    broken: BTreeSet<String>,
    unproven: BTreeSet<String>,
    failures: usize,
}

fn thread_and_text(line: &str) -> (&str, &str) {
    line.strip_prefix("Thread ")
        .and_then(|rest| rest.split_once(": "))
        .unwrap_or(("0", line))
}

fn function_in(text: &str) -> Option<&str> {
    let rest = text
        .strip_prefix("Autoharness: Checking function ")
        .or_else(|| text.strip_prefix("Checking harness "))?;
    rest.split(" against all possible")
        .next()
        .map(|name| name.trim_end_matches("..."))
}

fn failures_in(text: &str) -> Option<usize> {
    let (_, rest) = text.strip_prefix("Complete - ")?.split_once(", ")?;
    rest.split_whitespace().next()?.parse().ok()
}

fn outcome(output: &str) -> Outcome {
    let mut current: BTreeMap<&str, &str> = BTreeMap::new();
    let mut outcome = Outcome::default();
    for (thread, text) in output.lines().map(thread_and_text) {
        if let Some(function) = function_in(text) {
            current.insert(thread, function);
        }
        outcome.failures = outcome.failures.max(failures_in(text).unwrap_or_default());
        let Some(problem) = text.strip_prefix("Failed Checks: ") else {
            continue;
        };
        let function = current.get(thread).copied().unwrap_or_default();
        if problem.starts_with(LOOP) && !function.ends_with("'s contract") {
            outcome.unproven.insert(function.to_owned());
        } else {
            outcome.broken.insert(format!("{function}: {problem}"));
        }
    }
    outcome
}

pub(crate) fn check() -> Result<(), String> {
    let mut prove = command(PROVE, Some(tools::PROOFS))?;
    let output = prove.output().map_err(|error| error.to_string())?;
    let text = String::from_utf8_lossy(&output.stdout);
    let Outcome {
        broken,
        unproven,
        failures,
    } = outcome(&text);
    for function in &unproven {
        say(&format!(
            "Not proven: {function} loops over its input. Cover it with a property test."
        ));
    }
    if !broken.is_empty() {
        let list: Vec<String> = broken.into_iter().collect();
        return Err(format!("Some input breaks this code:\n{}", list.join("\n")));
    }
    if output.status.success() || (failures > 0 && failures == unproven.len()) {
        return Ok(());
    }
    Err(format!("{text}{}", String::from_utf8_lossy(&output.stderr)))
}
