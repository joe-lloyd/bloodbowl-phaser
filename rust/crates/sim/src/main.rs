mod candidates;
mod coaching;
mod command_settle;
mod coverage;
mod hands;
mod probe;
mod replay;

use std::{path::PathBuf, process::ExitCode};

const USAGE: &str = "usage: sim simulate < request.json\n       sim simulate --stream < requests.jsonl\n       sim replay <recording.jsonl>...\n       sim coverage <recording.jsonl>...\n       sim candidates <recording.jsonl>...\n       sim coach <recording.jsonl>...\n       sim coach-crew <recording.jsonl>...\n       sim bench-coach <recording.jsonl>...\n       sim probe <probe folder> <recording.jsonl>...\n       sim hands <probe.jsonl>...\n       sim play <recording.jsonl> <random|heuristic|planner|standard|hard|legend> [weights.json]\n       sim weight-bounds <name>...";

const WORKERS: usize = 3;

fn main() -> ExitCode {
    let arguments: Vec<String> = boundary::arguments();
    let Some((command, args)) = arguments.split_first() else {
        return usage();
    };
    match (command.as_str(), args) {
        ("simulate", []) => coaching::simulate::run(),
        ("simulate", [flag]) if flag == "--stream" => coaching::simulate::stream(),
        ("play", [file, level, weights @ ..]) if weights.len() <= 1 => {
            coaching::play::run(file.as_ref(), level, weights.first().map(AsRef::as_ref))
        }
        ("weight-bounds", [_, ..]) => coaching::play::bounds(args),
        ("probe", [folder, files @ ..]) if !files.is_empty() => {
            probe::compare_all(folder.as_ref(), &paths(files))
        }
        (_, []) => usage(),
        (command, files) => file_command(command, &paths(files)),
    }
}

fn file_command(command: &str, paths: &[PathBuf]) -> ExitCode {
    match command {
        "replay" => replay::replay_all(paths),
        "coverage" => coverage::report(paths),
        "candidates" => candidates::compare_all(paths),
        "coach" => coaching::compare_all(paths, 0),
        "coach-crew" => coaching::compare_all(paths, WORKERS),
        "bench-coach" => coaching::time_all(paths),
        "hands" => hands::compare_all(paths),
        _ => usage(),
    }
}

fn paths(arguments: &[String]) -> Vec<PathBuf> {
    arguments.iter().map(PathBuf::from).collect()
}

fn usage() -> ExitCode {
    replay::say(USAGE);
    ExitCode::FAILURE
}
