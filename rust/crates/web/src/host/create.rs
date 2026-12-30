use boundary::rulebook;
use domain::{
    engine::Engine,
    game::{Match, Voice},
    ids::TeamId,
    json::Json,
    new_match::{NewMatch, new_match},
    restore::{restore, restore_pending},
    state::words::Weather,
    table::Table,
    wire::{Names, Wire as _},
};

fn showing(game: Match) -> Match {
    Match {
        voice: Voice::Showing,
        ..game
    }
}

pub(super) fn fresh(options: &Json) -> Result<Engine, String> {
    let names = Names::default();
    let mut game = new_match(&NewMatch::from_json(options, &names)?, rulebook())?;
    if let Some(forecast) = options.get("forecast") {
        game.forecast = Some(Weather::from_json(forecast, &names)?);
    }
    if let Some(score) = options.get("startingScore") {
        let goals = Table::<TeamId, i32>::from_json(score, &game.names())?;
        for (team, value) in goals.iter() {
            game.score.set(team, *value);
        }
    }
    Ok(Engine::new(showing(game)))
}

pub(super) fn resumed(save: &Json) -> Result<Engine, String> {
    Ok(Engine::new(showing(restore(save, rulebook())?)))
}

pub(super) fn resynced(state: &Json) -> Result<Engine, String> {
    let game = showing(restore(state, rulebook())?);
    let pending = restore_pending(state, &game)?;
    Ok(Engine::resynced(game, pending))
}
