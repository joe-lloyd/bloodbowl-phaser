use std::{
    num::NonZero,
    path::{Path, PathBuf},
    thread,
};

use boundary::{read_recording, recordings_in, replay};

const FEWEST: usize = 30;

fn difference_in(file: &Path) -> Option<String> {
    let name = file.display();
    let recording = read_recording(file).unwrap();
    let difference = replay(&recording, |_, _, _| {}).err()?;
    Some(format!(
        "{name}, step {}: {}",
        difference.step, difference.what
    ))
}

fn first_differences(files: &[PathBuf]) -> Vec<String> {
    let workers = thread::available_parallelism().map_or(1, NonZero::get);
    let share = files.len().div_ceil(workers).max(1);
    thread::scope(|scope| {
        let running: Vec<_> = files
            .chunks(share)
            .map(|part| scope.spawn(|| part.iter().find_map(|file| difference_in(file))))
            .collect();
        running
            .into_iter()
            .filter_map(|worker| worker.join().unwrap())
            .collect()
    })
}

#[test]
fn recorded_matches_replay_the_same() {
    let folder = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../recordings");
    let files = recordings_in(&folder).unwrap();
    assert!(files.len() >= FEWEST, "only {} recordings", files.len());
    assert_eq!(first_differences(&files), Vec::<String>::new());
}
