use std::{
    io::Write as _,
    path::{Path, PathBuf},
    process::ExitCode,
};

pub(crate) use boundary::differences;
use boundary::{Difference, Recording, read_recording, replay};

pub(crate) fn say(text: &str) {
    drop(writeln!(std::io::stdout(), "{text}"));
}

fn compared(recording: &Recording) -> Result<usize, Difference> {
    replay(recording, |_, _, _| {})?;
    Ok(recording.steps.len())
}

fn report(file: &Path) -> bool {
    let name = file
        .file_stem()
        .map_or_default(|name| name.to_string_lossy().into_owned());
    match read_recording(file).map(|recording| compared(&recording)) {
        Ok(Ok(steps)) => {
            say(&format!("same {name}: {steps} commands"));
            true
        }
        Ok(Err(Difference { step, what })) => {
            say(&format!("DIFFERENT {name}: command {step}\n  {what}"));
            false
        }
        Err(problem) => {
            say(&format!("BROKEN {name}: {problem}"));
            false
        }
    }
}

pub(crate) fn replay_all(files: &[PathBuf]) -> ExitCode {
    report_all(files, "replay the same", report)
}

pub(crate) fn report_all(files: &[PathBuf], subject: &str, report: fn(&Path) -> bool) -> ExitCode {
    let same = files.iter().filter(|file| report(file)).count();
    say(&format!("{same} of {} matches {subject}", files.len()));
    if same == files.len() {
        ExitCode::SUCCESS
    } else {
        ExitCode::FAILURE
    }
}
