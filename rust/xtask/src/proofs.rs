use std::collections::{BTreeMap, BTreeSet};

use crate::{
    finding::say,
    tools::{self, command},
};

const PROVE: &str = "cargo kani autoharness -Z autoharness -Z unstable-options --harness-timeout 240s --package domain --output-format=terse";
const LONG_LOOPS: &str = "(variants::rules::(Rules|ArmourRules|FormatRules)|CalculateKickDestinationArgs|KickoffAirbornePositionChanged).as.core::fmt::Debug|rules::square_set::SquareSet.as.core::cmp::PartialEq";
const LOOP: &str = "unwinding assertion";

#[derive(Default)]
struct Outcome {
    broken: BTreeSet<String>,
    unproven: BTreeSet<String>,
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

fn outcome(output: &str) -> Outcome {
    let mut current: BTreeMap<&str, &str> = BTreeMap::new();
    let mut outcome = Outcome::default();
    for (thread, text) in output.lines().map(thread_and_text) {
        if let Some(function) = function_in(text) {
            current.insert(thread, function);
        }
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

fn complete(output: &str) -> bool {
    output.lines().any(|line| {
        let Some(summary) = line.strip_prefix("Complete - ") else {
            return false;
        };
        let Some((verified, total)) =
            summary.split_once(" successfully verified functions, 0 failures, ")
        else {
            return false;
        };
        verified.parse::<usize>().is_ok_and(|count| count > 0)
            && total.strip_suffix(" total.") == Some(verified)
    })
}

pub(crate) fn check() -> Result<(), String> {
    verify("--include-pattern", 100)?;
    verify("--exclude-pattern", 26)
}

fn verify(filter: &str, unwind: u32) -> Result<(), String> {
    let line = format!("{PROVE} {filter} {LONG_LOOPS} --default-unwind {unwind}");
    let mut prove = command(&line, Some(tools::PROOFS))?;
    let output = prove.output().map_err(|error| error.to_string())?;
    let text = String::from_utf8_lossy(&output.stdout);
    let Outcome { broken, unproven } = outcome(&text);
    for function in &unproven {
        say(&format!("Proof exceeded its loop bound in {function}."));
    }
    if !broken.is_empty() {
        let list: Vec<String> = broken.into_iter().collect();
        return Err(format!("Some input breaks this code:\n{}", list.join("\n")));
    }
    if output.status.success() && unproven.is_empty() && complete(&text) {
        return Ok(());
    }
    Err(format!("{text}{}", String::from_utf8_lossy(&output.stderr)))
}

#[cfg(test)]
mod tests {
    use super::{complete, outcome};

    #[test]
    fn only_a_complete_run_with_all_harnesses_verified_passes() {
        assert!(complete(
            "Complete - 21 successfully verified functions, 0 failures, 21 total."
        ));
        assert!(!complete(
            "Complete - 20 successfully verified functions, 1 failures, 21 total."
        ));
        assert!(!complete(
            "Complete - 0 successfully verified functions, 0 failures, 0 total."
        ));
        assert!(!complete("VERIFICATION:- SUCCESSFUL"));
    }

    #[test]
    fn an_unwind_failure_stays_with_its_own_thread() {
        let result = outcome(
            "Thread 1: Autoharness: Checking function first against all possible inputs...
Thread 2: Autoharness: Checking function second against all possible inputs...
Thread 1: Failed Checks: unwinding assertion loop 0",
        );
        assert!(result.unproven.contains("first"));
        assert!(!result.unproven.contains("second"));
    }
}
