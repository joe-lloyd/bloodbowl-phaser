use crate::{
    contract,
    finding::say,
    limits, proofs, rules, source,
    tools::{self, Tool, command, finish, run},
};

const WEB: &str = "trunk build --release true --public-url ./";

const CHECKS: [(&str, Option<Tool>); 7] = [
    ("cargo fmt --all --check", None),
    (
        "cargo clippy --quiet --workspace --all-targets --locked -- --deny warnings",
        None,
    ),
    (
        "cargo clippy --quiet --package web --target wasm32-unknown-unknown --locked -- --deny warnings",
        None,
    ),
    (
        "cccc --max-cyclomatic 10 --max-cognitive 12 --violations --format simple crates xtask",
        Some(tools::COMPLEXITY),
    ),
    (
        r"jscpd --min-tokens 50 --min-lines 6 --threshold 0 --similarity --ignore-pattern ^\s*use\s[^;]+; crates xtask",
        Some(tools::COPIES),
    ),
    ("cargo deny --log-level error check", Some(tools::PACKAGES)),
    (
        "cargo nextest run --workspace --locked --no-tests pass",
        Some(tools::TESTS),
    ),
];

pub(crate) fn house() -> Result<(), String> {
    let contract = contract::load()?;
    let mut files = source::load(&contract.source)?;
    files.extend(source::load("xtask")?);
    let mut found = contract::findings(&contract)?;
    found.extend(rules::findings(&files, &contract));
    for finding in &found {
        say(&finding.to_string());
    }
    if found.is_empty() {
        Ok(())
    } else {
        Err(format!("Failed: {} house rule findings", found.len()))
    }
}

pub(crate) fn check() -> Result<(), String> {
    house()?;
    for (line, tool) in CHECKS {
        run(line, tool)?;
    }
    proofs::check()
}

pub(crate) fn mutate(files: &[String]) -> Result<(), String> {
    let mut line = "cargo mutants --package domain --test-package domain,boundary --profile mutants --no-shuffle".to_owned();
    for file in files {
        line.push_str(" --file ");
        line.push_str(file);
    }
    let mutants = run(&line, Some(tools::MUTANTS));
    let limits = limits::check(files);
    mutants.and(limits)
}

pub(crate) fn web() -> Result<(), String> {
    let mut build = command(WEB, Some(tools::WEB))?;
    build.current_dir("crates/web").env_remove("NO_COLOR");
    finish(build, WEB)
}
