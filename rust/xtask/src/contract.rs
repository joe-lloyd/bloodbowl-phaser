use std::{
    collections::BTreeMap,
    path::{Path, PathBuf},
    process::Command,
};

use serde::Deserialize;

use crate::{finding::Finding, source};

const CONTRACT: &str = "architecture.json";
const CAPABILITIES: [&str; 6] = ["clock", "randomness", "io", "env", "logging", "timers"];

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct Contract {
    pub(crate) source: String,
    pub(crate) layers: BTreeMap<String, Layer>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct Layer {
    imports: Vec<String>,
    packages: Option<Vec<String>>,
    #[serde(default)]
    forbid: Vec<String>,
}

impl Layer {
    pub(crate) fn is_pure(&self) -> bool {
        !self.forbid.is_empty()
    }
}

#[derive(Deserialize)]
struct Metadata {
    packages: Vec<Package>,
}

#[derive(Deserialize)]
struct Package {
    name: String,
    manifest_path: PathBuf,
    dependencies: Vec<Dependency>,
}

#[derive(Deserialize)]
struct Dependency {
    name: String,
    kind: Option<String>,
    path: Option<String>,
}

fn layer_problem(name: &str, contract: &Contract) -> Option<String> {
    let layer = contract.layers.get(name)?;
    if let Some(unknown) = layer
        .imports
        .iter()
        .find(|other| !contract.layers.contains_key(*other))
    {
        return Some(format!("layer {name} imports unknown layer {unknown}"));
    }
    if let Some(unknown) = layer
        .forbid
        .iter()
        .find(|other| !CAPABILITIES.contains(&other.as_str()))
    {
        return Some(format!("layer {name} forbids unknown capability {unknown}"));
    }
    (layer.is_pure() && layer.packages.is_none())
        .then(|| format!("layer {name} forbids capabilities, so it needs a packages list"))
}

pub(crate) fn load() -> Result<Contract, String> {
    let text = source::read(Path::new(CONTRACT))?;
    let contract: Contract =
        serde_json::from_str(&text).map_err(|error| format!("{CONTRACT}: {error}"))?;
    match contract
        .layers
        .keys()
        .find_map(|name| layer_problem(name, &contract))
    {
        Some(problem) => Err(format!("{CONTRACT}: {problem}")),
        None => Ok(contract),
    }
}

fn metadata() -> Result<Metadata, String> {
    let output = Command::new("cargo")
        .args(["metadata", "--format-version=1", "--no-deps"])
        .output()
        .map_err(|error| format!("cargo metadata: {error}"))?;
    if !output.status.success() {
        return Err(String::from_utf8_lossy(&output.stderr).into_owned());
    }
    serde_json::from_slice(&output.stdout).map_err(|error| format!("cargo metadata: {error}"))
}

fn dependency_problem(layer: &Layer, dependency: &Dependency) -> Option<String> {
    let name = &dependency.name;
    if dependency.kind.as_deref() == Some("dev") {
        return None;
    }
    if dependency.path.is_some() {
        return (!layer.imports.contains(name)).then(|| format!("may not import {name}"));
    }
    let allowed = layer.packages.as_ref()?;
    (!allowed.contains(name)).then(|| format!("may not use the package {name}"))
}

fn inherits_lints(manifest: &str) -> bool {
    let mut lines = manifest.lines().map(str::trim);
    lines.any(|line| line == "[lints]") && lines.next() == Some("workspace = true")
}

fn without_lints(packages: &[Package]) -> Result<Vec<Finding>, String> {
    let mut found = Vec::new();
    for package in packages {
        if !inherits_lints(&source::read(&package.manifest_path)?) {
            found.push(Finding {
                path: package.manifest_path.clone(),
                line: 1,
                rule: "workspace-lints",
                message: format!(
                    "{} skips every lint rule. Add [lints] with workspace = true.",
                    package.name
                ),
            });
        }
    }
    Ok(found)
}

pub(crate) fn findings(contract: &Contract) -> Result<Vec<Finding>, String> {
    let packages = metadata()?.packages;
    let mut found = without_lints(&packages)?;
    for (name, layer) in &contract.layers {
        let manifest = Path::new(&contract.source).join(name).join("Cargo.toml");
        let Some(package) = packages.iter().find(|package| package.name == *name) else {
            return Err(format!("{CONTRACT}: no crate for layer {name}"));
        };
        let problems = package
            .dependencies
            .iter()
            .filter_map(|other| dependency_problem(layer, other));
        found.extend(problems.map(|problem| Finding {
            path: manifest.clone(),
            line: 1,
            rule: "layers",
            message: format!("{name} {problem}. {CONTRACT} lists what each layer may use."),
        }));
    }
    Ok(found)
}
