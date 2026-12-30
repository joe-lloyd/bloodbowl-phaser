use std::{
    fs,
    ops::Range,
    path::Path,
    process::{Command, Stdio},
};

use syn::{
    BinOp, ExprBinary, ItemMod,
    spanned::Spanned as _,
    visit::{self, Visit},
};

use crate::{
    finding::{Finding, say},
    source::{self, SourceFile},
};

const DOMAIN: &str = "crates/domain/src";
const COPY: &str = "target/limits/project";
const BUILD: &str = "target/limits/build";

struct Limit {
    range: Range<usize>,
    line: usize,
    swapped: &'static str,
}

#[derive(Default)]
struct Limits(Vec<Limit>);

#[expect(
    clippy::wildcard_enum_match_arm,
    reason = "syn can add operators in any release"
)]
fn swapped(operator: &BinOp) -> Option<&'static str> {
    match operator {
        BinOp::Lt(_) => Some("<="),
        BinOp::Le(_) => Some("<"),
        BinOp::Gt(_) => Some(">="),
        BinOp::Ge(_) => Some(">"),
        _ => None,
    }
}

impl<'ast> Visit<'ast> for Limits {
    fn visit_expr_binary(&mut self, expression: &'ast ExprBinary) {
        if let Some(swapped) = swapped(&expression.op) {
            let span = expression.op.span();
            self.0.push(Limit {
                range: span.byte_range(),
                line: span.start().line,
                swapped,
            });
        }
        visit::visit_expr_binary(self, expression);
    }

    fn visit_item_mod(&mut self, item: &'ast ItemMod) {
        let is_inline_check = item.content.is_some()
            && item
                .attrs
                .iter()
                .any(|attribute| attribute.path().is_ident("cfg"));
        if !is_inline_check {
            visit::visit_item_mod(self, item);
        }
    }
}

fn copy_folder(from: &Path, to: &Path) -> Result<(), String> {
    let failed = |error: std::io::Error| format!("{}: {error}", from.display());
    fs::create_dir_all(to).map_err(failed)?;
    for entry in fs::read_dir(from).map_err(failed)? {
        let entry = entry.map_err(failed)?;
        let target = to.join(entry.file_name());
        if entry.path().is_dir() {
            copy_folder(&entry.path(), &target)?;
        } else {
            fs::copy(entry.path(), target).map_err(failed)?;
        }
    }
    Ok(())
}

fn copy_project() -> Result<(), String> {
    if Path::new(COPY).exists() {
        fs::remove_dir_all(COPY).map_err(|error| format!("{COPY}: {error}"))?;
    }
    for folder in ["crates", "xtask", "data", "recordings", ".cargo"] {
        copy_folder(Path::new(folder), &Path::new(COPY).join(folder))?;
    }
    for file in ["Cargo.toml", "Cargo.lock"] {
        fs::copy(file, Path::new(COPY).join(file)).map_err(|error| format!("{file}: {error}"))?;
    }
    Ok(())
}

fn tests_pass() -> Result<bool, String> {
    Command::new("cargo")
        .args(["test", "--quiet", "--profile", "mutants"])
        .args(["--package", "domain", "--package", "boundary"])
        .current_dir(COPY)
        .env(
            "CARGO_TARGET_DIR",
            std::path::absolute(BUILD).map_err(|error| error.to_string())?,
        )
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status()
        .map(|status| status.success())
        .map_err(|error| format!("cargo test: {error}"))
}

fn write(path: &Path, text: &str) -> Result<(), String> {
    fs::write(path, text).map_err(|error| format!("{}: {error}", path.display()))
}

fn survivors(file: &SourceFile, limits: Vec<Limit>) -> Result<Vec<Finding>, String> {
    let copy = Path::new(COPY).join(&file.path);
    let mut found = Vec::new();
    for limit in limits {
        let mut text = file.text.clone();
        text.replace_range(limit.range, limit.swapped);
        write(&copy, &text)?;
        if tests_pass()? {
            found.push(Finding {
                path: file.path.clone(),
                line: limit.line,
                rule: "exact-limits",
                message: format!(
                    "Every test still passes with {} here. Test the value on the limit.",
                    limit.swapped
                ),
            });
        }
    }
    write(&copy, &file.text)?;
    Ok(found)
}

pub(crate) fn check(only: &[String]) -> Result<(), String> {
    copy_project()?;
    if !tests_pass()? {
        return Err("The tests in crates/domain fail before anything is changed.".to_owned());
    }
    let mut count = 0_usize;
    let mut found = Vec::new();
    for file in source::load(DOMAIN)? {
        if !only.is_empty() && !only.iter().any(|path| Path::new(path) == file.path) {
            continue;
        }
        let mut limits = Limits::default();
        limits.visit_file(&file.syntax);
        count = count.saturating_add(limits.0.len());
        found.extend(survivors(&file, limits.0)?);
    }
    for finding in &found {
        say(&finding.to_string());
    }
    say(&format!(
        "{count} limits moved by one, {} not noticed",
        found.len()
    ));
    if found.is_empty() {
        Ok(())
    } else {
        Err("A limit has no test on its edge.".to_owned())
    }
}
