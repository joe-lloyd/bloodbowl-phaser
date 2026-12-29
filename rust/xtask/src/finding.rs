use std::{
    fmt,
    io::{Write as _, stderr},
    path::PathBuf,
};

#[derive(Debug)]
pub(crate) struct Finding {
    pub(crate) path: PathBuf,
    pub(crate) line: usize,
    pub(crate) rule: &'static str,
    pub(crate) message: String,
}

impl fmt::Display for Finding {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        let Self {
            path,
            line,
            rule,
            message,
        } = self;
        write!(formatter, "{}:{line} {rule}: {message}", path.display())
    }
}

pub(crate) fn say(message: &str) {
    if writeln!(stderr(), "{message}").is_err() {
        std::process::abort();
    }
}
