#[must_use]
pub fn arguments() -> Vec<String> {
    std::env::args().skip(1).collect()
}

mod differences;
mod figures;
mod library;
mod recording;
mod replay;
mod text;

pub use differences::differences;
pub use figures::figures;
pub use library::library;
pub use recording::{
    Decision, Probe, Recording, Step, read_lines, read_probes, read_recording, recordings_in,
    text_of,
};
pub use replay::rulebook;
pub use replay::{Difference, events_json, fault_text, opening_match, rehearsed, replay};
pub use text::{canonical, fnv1a, parse};
