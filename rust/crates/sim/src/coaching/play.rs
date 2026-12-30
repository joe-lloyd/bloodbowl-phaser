use std::{path::Path, process::ExitCode, rc::Rc};

use boundary::{library, parse, read_recording, text_of};
use coach::{
    candidates::DecisionPoint,
    coach_choice::CoachChoice,
    difficulty::{Coach, Level, Table},
    planner::default_weight_file,
    playouts::{Clock, StoppedClock},
    random::random_coach,
    weight_file::{parse_weight_file, weight_bounds},
};
use domain::{game::Match, state::words::Phase};

use super::{Follower, advanced};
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

fn opponent(level: &str, file: Option<&Path>) -> Result<Option<Coach>, String> {
    let level = match level {
        "random" if file.is_none() => return Ok(None),
        "random" => return Err("random does not use a weight file".into()),
        "planner" => Level::Planner,
        "standard" => Level::Standard,
        "hard" => Level::Hard,
        "legend" => Level::Legend,
        _ => return Err(format!("unknown level {level}")),
    };
    let weights = if let Some(path) = file {
        parse_weight_file(&parse(&text_of(path)?)?, &library().rosters)?
    } else {
        default_weight_file()
    };
    Ok(Some(Coach::tuned(level, weights).without_deadline()))
}

fn act(follower: &mut Follower, point: &DecisionPoint, choice: &CoachChoice) -> Result<(), String> {
    let candidate = point
        .candidates
        .get(choice.index)
        .ok_or("coach chose a missing candidate")?;
    follower.choose(point, choice.index);
    for command in candidate.commands() {
        let command = choice.routed(command);
        let reply = follower.engine.execute(&command);
        follower.settle(&command, &reply);
        if reply.refusal.is_some() {
            break;
        }
    }
    Ok(())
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
    let mut follower = Follower::new(&read_recording(file)?)?;
    follower.engine.hush();
    let mut rng = advanced(follower.engine.game.dice.initial(), 0);
    let clock: Rc<dyn Clock> = Rc::new(StoppedClock);
    let mut coaches = follower
        .engine
        .game
        .team_ids()
        .map(|team| Ok((team, opponent(level, weights)?)))
        .collect::<Result<Vec<_>, String>>()?;
    for turn in 0..LIMIT {
        if follower.engine.game.phase == Phase::GameOver {
            return Ok(result(&follower.engine.game, turn));
        }
        let point = follower.point();
        let game = &follower.engine.game;
        if point.candidates.is_empty() {
            return Err(format!(
                "no candidates in {:?} {:?} after {turn} decisions",
                game.phase, game.sub_phase
            ));
        }
        let (_, coach) = coaches
            .iter_mut()
            .find(|(team, _)| *team == point.team)
            .ok_or("unknown deciding team")?;
        let choice = match coach {
            Some(coach) => coach.choose(
                Table {
                    engine: &follower.engine,
                    point: &point,
                },
                &mut rng,
                &clock,
            ),
            None => random_coach(&point, &mut rng),
        };
        act(&mut follower, &point, &choice)?;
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
