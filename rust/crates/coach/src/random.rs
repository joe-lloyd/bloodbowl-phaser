use alloc::vec::Vec;
use core::mem::{Discriminant, discriminant};

use domain::commands::Command;

use crate::{
    candidates::{CandidateKind, DecisionPoint},
    coach_choice::CoachChoice,
    rng::CoachRng,
};

struct CommandGroup {
    kind: Discriminant<Command>,
    places: Vec<usize>,
    weight: f64,
}

const fn weight_of(kind: CandidateKind) -> f64 {
    match kind {
        CandidateKind::EndActivation => 0.15,
        CandidateKind::EndTurn => 0.05,
        CandidateKind::Decision
        | CandidateKind::Setup
        | CandidateKind::Kickoff
        | CandidateKind::Declare
        | CandidateKind::Step => 1.0,
    }
}

fn groups_of(point: &DecisionPoint) -> Vec<CommandGroup> {
    let mut groups: Vec<CommandGroup> = Vec::new();
    for (place, candidate) in point.candidates.iter().enumerate() {
        let kind = discriminant(&candidate.command);
        match groups.iter_mut().find(|group| group.kind == kind) {
            Some(group) => group.places.push(place),
            None => {
                groups.push(CommandGroup {
                    kind,
                    places: Vec::from([place]),
                    weight: weight_of(candidate.kind),
                });
            }
        }
    }
    groups
}

#[must_use]
pub fn random_coach(point: &DecisionPoint, rng: &mut CoachRng) -> CoachChoice {
    let groups = groups_of(point);
    let mut roll = rng.draw() * groups.iter().fold(0.0, |sum, group| sum + group.weight);
    let drawn = groups.iter().find(|group| {
        roll -= group.weight;
        roll <= 0.0
    });
    let places = drawn
        .or_else(|| groups.last())
        .map_or_default(|group| group.places.as_slice());
    let index = rng.pick(places).copied().unwrap_or(0);
    CoachChoice {
        index,
        ..CoachChoice::default()
    }
}
