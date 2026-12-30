mod contract;
mod finding;
mod gates;
mod limits;
mod proofs;
mod rules;
mod source;
mod tools;
mod web;

use std::process::ExitCode;

const USAGE: &str = "usage: cargo xtask <command>

  check           every rule: house rules, format, lint, complexity, copies, packages, tests, proofs
  house           only the rules in xtask/src/rules and architecture.json
  prove           try every input on every function in crates/domain with Kani
  mutate [file]   break the code in crates/domain and see whether a test notices
  web             build the web version into ../public/rust";

fn main() -> ExitCode {
    let arguments: Vec<String> = std::env::args().skip(1).collect();
    let result = match arguments.first().map(String::as_str) {
        Some("check") => gates::check(),
        Some("house") => gates::house(),
        Some("prove") => proofs::check(),
        Some("mutate") => gates::mutate(arguments.get(1..).unwrap_or_default()),
        Some("web") => web::build(),
        _ => Err(USAGE.to_owned()),
    };
    match result {
        Ok(()) => ExitCode::SUCCESS,
        Err(message) => {
            finding::say(&message);
            ExitCode::FAILURE
        }
    }
}
