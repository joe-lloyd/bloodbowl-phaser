use std::{
    fs,
    path::{Path, PathBuf},
};

pub(crate) struct SourceFile {
    pub(crate) path: PathBuf,
    pub(crate) text: String,
    pub(crate) syntax: syn::File,
}

impl SourceFile {
    pub(crate) fn crate_folder(&self, source: &str) -> Option<&str> {
        self.path
            .strip_prefix(source)
            .ok()?
            .components()
            .next()?
            .as_os_str()
            .to_str()
    }
}

pub(crate) fn read(path: &Path) -> Result<String, String> {
    fs::read_to_string(path).map_err(|error| format!("{}: {error}", path.display()))
}

fn rust_paths(folder: &Path, found: &mut Vec<PathBuf>) -> Result<(), String> {
    let entries = fs::read_dir(folder).map_err(|error| format!("{}: {error}", folder.display()))?;
    for entry in entries {
        let path = entry.map_err(|error| error.to_string())?.path();
        if path.is_dir() {
            rust_paths(&path, found)?;
        } else if path.extension().is_some_and(|extension| extension == "rs") {
            found.push(path);
        }
    }
    Ok(())
}

pub(crate) fn load(folder: &str) -> Result<Vec<SourceFile>, String> {
    let mut paths = Vec::new();
    rust_paths(Path::new(folder), &mut paths)?;
    paths.sort();
    paths
        .into_iter()
        .map(|path| {
            let text = read(&path)?;
            let syntax =
                syn::parse_file(&text).map_err(|error| format!("{}: {error}", path.display()))?;
            Ok(SourceFile { path, text, syntax })
        })
        .collect()
}
