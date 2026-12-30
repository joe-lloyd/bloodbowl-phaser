use alloc::vec::Vec;

use domain::{
    commands::{Command, MoveStep},
    rules::{barricades::step_square, pitch_squares::barricade_between},
    square::Square,
    variants::Format,
};

use crate::{
    activation::Activation,
    candidate::Candidate,
    coach_choice::CoachChoice,
    routes::{Route, squares_before_dice},
};

fn one_square_move(step: &Candidate) -> Option<&MoveStep> {
    let Command::Move(command) = &step.command else {
        return None;
    };
    match command.path.as_slice() {
        [only] => Some(only),
        _ => None,
    }
}

fn step_to(square: Square) -> MoveStep {
    MoveStep {
        x: square.column(),
        y: square.row(),
        reckless: None,
    }
}

#[must_use]
pub fn route_ahead(format: &Format, plan: &Activation, step: &Candidate) -> Option<Vec<MoveStep>> {
    let first = one_square_move(step)?;
    let route = plan.intent.route()?;
    let mut from = step_square(first);
    let mut path = Vec::from([first.clone()]);
    for square in route.path().into_iter().skip(1) {
        if !from.is_beside(square) || barricade_between(format, from, square) {
            break;
        }
        path.push(step_to(square));
        from = square;
    }
    (path.len() > 1).then_some(path)
}

#[must_use]
pub fn with_open_path(step: CoachChoice, route: &Route) -> CoachChoice {
    let path = step.path.as_deref().unwrap_or_default();
    let open: Vec<MoveStep> = path
        .iter()
        .take(squares_before_dice(route))
        .cloned()
        .collect();
    if open.len() > 1 {
        CoachChoice {
            open_path: Some(open),
            ..step
        }
    } else {
        step
    }
}
