mod replay;

use std::{path::PathBuf, process::ExitCode};

const USAGE: &str = "usage: sim replay <recording.jsonl>...";

fn main() -> ExitCode {
    let arguments: Vec<String> = std::env::args().skip(1).collect();
    match arguments.split_first() {
        Some((command, files)) if command == "replay" && !files.is_empty() => {
            replay::replay_all(&files.iter().map(PathBuf::from).collect::<Vec<_>>())
        }
        _ => {
            replay::say(USAGE);
            ExitCode::FAILURE
        }
    }
}
