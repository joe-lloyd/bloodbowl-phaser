use alloc::vec::Vec;

use domain::game::Match;

use crate::{
    candidates::{Candidate, CandidateKind, DecisionPoint, Label},
    coach_choice::CoachChoice,
    rng::CoachRng,
};

const BEST_KICK: &[&str] = &["Kick: Blitz line", "Kick: Press"];
const BEST_RECEIVE: &[&str] = &["Balanced", "Receive: Wedge", "Receive: Full line"];

fn is_named(candidate: &Candidate, names: &[&str]) -> bool {
    matches!(&candidate.label, Label::Formation(name) if names.contains(name))
}

#[must_use]
pub fn setup_choice(m: &Match, point: &DecisionPoint, rng: &mut CoachRng) -> Option<CoachChoice> {
    let setups = || {
        (0..)
            .zip(&point.candidates)
            .filter(|(_, candidate)| candidate.kind == CandidateKind::Setup)
    };
    setups().nth(1)?;
    let is_kicking = m
        .setup
        .as_ref()
        .is_some_and(|setup| setup.kicking_team == Some(point.team));
    let names = if is_kicking { BEST_KICK } else { BEST_RECEIVE };
    let mut places: Vec<usize> = setups()
        .filter(|(_, candidate)| is_named(candidate, names))
        .map(|(place, _)| place)
        .collect();
    if places.is_empty() {
        places.extend(setups().map(|(place, _)| place));
    }
    rng.pick(&places).map(|&index| CoachChoice {
        index,
        ..CoachChoice::default()
    })
}
