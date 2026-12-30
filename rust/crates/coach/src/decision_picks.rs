use domain::commands::Command;

use crate::candidates::Candidate;

#[must_use]
pub fn first(candidates: &[Candidate], test: impl Fn(&Command) -> bool) -> Option<usize> {
    candidates
        .iter()
        .position(|candidate| test(&candidate.command))
}

#[must_use]
pub fn best(candidates: &[Candidate], score: impl Fn(&Command) -> Option<f64>) -> Option<usize> {
    let mut pick = None;
    let mut pick_score = f64::NEG_INFINITY;
    for (index, candidate) in candidates.iter().enumerate() {
        if let Some(value) = score(&candidate.command).filter(|value| *value > pick_score) {
            pick = Some(index);
            pick_score = value;
        }
    }
    pick
}
