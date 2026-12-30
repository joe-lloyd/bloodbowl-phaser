mod candidates;
mod coaching;
mod coverage;
mod hands;
mod probe;
mod replay;

use std::{path::PathBuf, process::ExitCode};

const USAGE: &str = "usage: sim replay <recording.jsonl>...\n       sim coverage <recording.jsonl>...\n       sim candidates <recording.jsonl>...\n       sim coach <recording.jsonl>...\n       sim coach-crew <recording.jsonl>...\n       sim bench-coach <recording.jsonl>...\n       sim probe <probe folder> <recording.jsonl>...\n       sim hands <probe.jsonl>...\n       sim play <recording.jsonl> <random|planner|standard|hard|legend> [weights.json]\n       sim weight-bounds <name>...";

const WORKERS: usize = 3;

fn main() -> ExitCode {
    let arguments: Vec<String> = boundary::arguments();
    match arguments.split_first() {
        Some((command, files)) if command == "replay" && !files.is_empty() => {
            replay::replay_all(&files.iter().map(PathBuf::from).collect::<Vec<_>>())
        }
        Some((command, files)) if command == "coverage" && !files.is_empty() => {
            coverage::report(&files.iter().map(PathBuf::from).collect::<Vec<_>>())
        }
        Some((command, files)) if command == "candidates" && !files.is_empty() => {
            candidates::compare_all(&files.iter().map(PathBuf::from).collect::<Vec<_>>())
        }
        Some((command, files)) if command == "coach" && !files.is_empty() => {
            coaching::compare_all(&files.iter().map(PathBuf::from).collect::<Vec<_>>(), 0)
        }
        Some((command, files)) if command == "coach-crew" && !files.is_empty() => {
            coaching::compare_all(
                &files.iter().map(PathBuf::from).collect::<Vec<_>>(),
                WORKERS,
            )
        }
        Some((command, files)) if command == "bench-coach" && !files.is_empty() => {
            coaching::time_all(&files.iter().map(PathBuf::from).collect::<Vec<_>>())
        }
        Some((command, [folder, files @ ..])) if command == "probe" && !files.is_empty() => {
            probe::compare_all(
                folder.as_ref(),
                &files.iter().map(PathBuf::from).collect::<Vec<_>>(),
            )
        }
        Some((command, files)) if command == "hands" && !files.is_empty() => {
            hands::compare_all(&files.iter().map(PathBuf::from).collect::<Vec<_>>())
        }
        Some((command, [file, level, weights @ ..])) if command == "play" && weights.len() <= 1 => {
            coaching::play::run(file.as_ref(), level, weights.first().map(AsRef::as_ref))
        }
        Some((command, names)) if command == "weight-bounds" && !names.is_empty() => {
            coaching::play::bounds(names)
        }
        _ => {
            replay::say(USAGE);
            ExitCode::FAILURE
        }
    }
}
