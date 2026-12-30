use std::{path::Path, process::ExitCode};

use boundary::{parse, read_recording, text_of};
use coach::weight_file::weight_bounds;
use domain::game::Match;

use super::{
    Follower,
    simulate::{Player, Route, Simulation},
};
use crate::replay::say;

const LIMIT: usize = 10_000;

pub(crate) fn bounds(names: &[String]) -> ExitCode {
    for name in names {
        let Some(range) = weight_bounds(name) else {
            say(&format!("unknown weight {name}"));
            return ExitCode::FAILURE;
        };
        say(&format!("{name} {} {}", range.least, range.most));
    }
    ExitCode::SUCCESS
}

fn result(game: &Match, decisions: usize) -> String {
    let scores: Vec<_> = game
        .team_ids()
        .map(|team| game.score.count(team).to_string())
        .collect();
    format!(
        "game over after {decisions} decisions, score {}",
        scores.join("-")
    )
}

fn play(file: &Path, level: &str, weights: Option<&Path>) -> Result<String, String> {
    let follower = Follower::new(&read_recording(file)?)?;
    let raw = weights
        .map(text_of)
        .transpose()?
        .map(|s| parse(&s))
        .transpose()?;
    let players = follower
        .engine
        .game
        .team_ids()
        .map(|_| Player::read(level, raw.as_ref()))
        .collect::<Result<Vec<_>, _>>()?;
    let seed = follower.engine.game.dice.initial();
    let mut simulation = Simulation::new(follower, players, seed);
    for turn in 0..LIMIT {
        if simulation.finished() {
            return Ok(result(simulation.game(), turn));
        }
        if simulation.advance(Route::Planned)?.is_none() {
            return Err(format!("no candidates after {turn} decisions"));
        }
    }
    Err(format!("game unfinished after {LIMIT} decisions"))
}

pub(crate) fn run(file: &Path, level: &str, weights: Option<&Path>) -> ExitCode {
    match play(file, level, weights) {
        Ok(result) => {
            say(&result);
            ExitCode::SUCCESS
        }
        Err(error) => {
            say(&error);
            ExitCode::FAILURE
        }
    }
}
