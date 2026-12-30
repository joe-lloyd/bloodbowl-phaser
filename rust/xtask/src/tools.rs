use std::{
    env,
    ffi::OsString,
    path::{Path, PathBuf},
    process::Command,
};

use crate::finding::say;

pub(crate) const COMPLEXITY: Tool = Tool("cccc-cli@1.10.3");
pub(crate) const COPIES: Tool = Tool("jscpd@5.4.4");
pub(crate) const MUTANTS: Tool = Tool("cargo-mutants@27.1.0");
pub(crate) const PACKAGES: Tool = Tool("cargo-deny@0.22.3");
pub(crate) const PROOFS: Tool = Tool("kani-verifier@0.69.0");
pub(crate) const TESTS: Tool = Tool("cargo-nextest@0.9.154");
pub(crate) const BINDGEN: Tool = Tool("wasm-bindgen-cli@0.2.130");

#[derive(Clone, Copy)]
pub(crate) struct Tool(&'static str);

fn succeeds(command: &mut Command) -> Result<bool, String> {
    command
        .status()
        .map(|status| status.success())
        .map_err(|error| format!("{}: {error}", command.get_program().display()))
}

fn has_binstall() -> bool {
    Command::new("cargo")
        .args(["binstall", "-V"])
        .output()
        .is_ok_and(|output| output.status.success())
}

impl Tool {
    fn root(self) -> Result<PathBuf, String> {
        let home = env::home_dir().ok_or("This user has no home folder for the tools.")?;
        Ok(home.join(".cache/rust-project-tools").join(self.0))
    }

    fn install(self, root: &Path) -> Result<(), String> {
        say(&format!("Installing {} once for this machine", self.0));
        let mut install = Command::new("cargo");
        if has_binstall() {
            install.args([
                "binstall",
                "--no-confirm",
                "--disable-strategies",
                "quick-install",
            ]);
        } else {
            install.args(["install", "--quiet", "--locked"]);
        }
        if succeeds(install.arg("--root").arg(root).arg(self.0))? {
            Ok(())
        } else {
            Err(format!("Installing {} failed.", self.0))
        }
    }

    fn search_path(self) -> Result<OsString, String> {
        let root = self.root()?;
        let folder = root.join("bin");
        if !folder.exists() {
            self.install(&root)?;
        }
        let rest = env::var_os("PATH").unwrap_or_default();
        env::join_paths(std::iter::once(folder).chain(env::split_paths(&rest)))
            .map_err(|error| error.to_string())
    }
}

pub(crate) fn command(line: &str, tool: Option<Tool>) -> Result<Command, String> {
    say(&format!("$ {line}"));
    let mut words = line.split_whitespace();
    let mut command = Command::new(words.next().ok_or("An empty command cannot run.")?);
    command.args(words);
    if let Some(tool) = tool {
        command.env("PATH", tool.search_path()?);
    }
    Ok(command)
}

pub(crate) fn finish(mut command: Command, line: &str) -> Result<(), String> {
    if succeeds(&mut command)? {
        Ok(())
    } else {
        Err(format!("Failed: {line}"))
    }
}

pub(crate) fn run(line: &str, tool: Option<Tool>) -> Result<(), String> {
    finish(command(line, tool)?, line)
}
