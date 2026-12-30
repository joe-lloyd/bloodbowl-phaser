use domain::{
    rules::{
        chebyshev::chebyshev,
        pitch_squares::is_on_pitch,
        scatter::{D8_DIRECTIONS, scatter_path},
    },
    square::Square,
    state::questions::ScatterChoice,
    variants::Format,
};

const OFF_PITCH_MISS: i32 = 6;
const FACES: f64 = 8.0;

fn miss(format: &Format, aim: Square, directions: &[i32]) -> i32 {
    let path = scatter_path(format, aim, directions).unwrap_or_default();
    let landing = path.last().copied().unwrap_or(aim);
    if is_on_pitch(format, landing) {
        chebyshev(aim, landing)
    } else {
        OFF_PITCH_MISS
    }
}

fn miss_after_reroll(format: &Format, choice: &ScatterChoice, step: usize) -> f64 {
    let mut directions = choice.directions.clone();
    let rerolled = D8_DIRECTIONS.iter().map(|reroll| {
        if let Some(direction) = directions.get_mut(step) {
            *direction = *reroll;
        }
        miss(format, choice.aim, &directions)
    });
    f64::from(rerolled.sum::<i32>()) / FACES
}

#[must_use]
pub fn rerolls_scatter(format: &Format, choice: &ScatterChoice) -> bool {
    let applied = scatter_path(format, choice.aim, &choice.directions)
        .unwrap_or_default()
        .len();
    let mut best = None;
    let mut best_miss = f64::from(miss(format, choice.aim, &choice.directions));
    for step in 0..applied {
        let expected = miss_after_reroll(format, choice, step);
        if expected < best_miss {
            best = Some(step);
            best_miss = expected;
        }
    }
    best.is_some_and(|best| usize::try_from(choice.step) == Ok(best))
}
