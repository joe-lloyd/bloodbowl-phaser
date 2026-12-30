use std::path::Path;

use boundary::{read_recording, recordings_in, replay};

#[test]
fn recorded_matches_replay_the_same() {
    let folder = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../recordings");
    let files = recordings_in(&folder).unwrap();
    let outcomes: Vec<String> = files
        .iter()
        .filter_map(|file| {
            let name = file.file_name().unwrap().to_string_lossy();
            let recording = read_recording(file).unwrap();
            let difference = replay(&recording, |_, _, _| {}).err()?;
            Some(format!(
                "{name}, step {}: {}",
                difference.step, difference.what
            ))
        })
        .collect();
    assert_eq!(outcomes, Vec::<String>::new());
    assert!(files.len() >= 30, "only {} recordings", files.len());
}
