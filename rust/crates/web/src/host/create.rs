use boundary::{fault_text, opening_match, rulebook};
use domain::{
    engine::Engine,
    game::{Match, Voice},
    ids::TeamId,
    json::Json,
    restore::{restore, restore_pending},
    setup::deployment::seat_formation,
    square::Square,
    state::words::{Phase, Status},
    table::Table,
    wire::Wire as _,
};

fn showing(game: Match) -> Match {
    Match {
        voice: Voice::Showing,
        ..game
    }
}

fn arena(game: &mut Match) -> Result<(), String> {
    for team in game.team_ids() {
        let players: Vec<_> = game.squad(team).collect();
        let formation = seat_formation(game, team, &players).map_err(fault_text)?;
        for position in formation {
            let player = game.player_mut(position.player).map_err(fault_text)?;
            player.at = Some(Square::of(position.x, position.y));
            player.status = Status::Active;
        }
    }
    Ok(())
}

pub(super) fn fresh(options: &Json) -> Result<Engine, String> {
    let mut game = opening_match(options)?;
    if options.get("scenario").is_some() {
        game.turns.counts = game
            .team_ids()
            .map(|team| (team, game.turn.number))
            .collect();
    }
    if game.phase == Phase::SandboxIdle && game.teams.len() == 4 {
        arena(&mut game)?;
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
