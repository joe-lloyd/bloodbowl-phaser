use alloc::vec::Vec;

use domain::{
    controllers::pass_controller::{
        CheckInterceptionsArgs, InterceptionAttempt, check_interceptions,
    },
    ids::TeamId,
    rules::roll_preview::{InterceptTargetArgs, intercept_target},
    skill::Skill,
    square::Square,
    state::player::Player,
    table::Table,
};

use crate::{
    board::{Board, FieldPlayer},
    chance::d6,
};

fn chance_of(
    board: &Board,
    thrower: &FieldPlayer,
    (interceptor, modifier): (&FieldPlayer, i32),
) -> f64 {
    let rivals = board
        .everyone()
        .iter()
        .filter(|player| player.team != interceptor.team);
    let passing_team: Vec<&Player> = rivals
        .map(|player| {
            if player.id == thrower.id {
                &**thrower
            } else {
                &**player
            }
        })
        .collect();
    let args = InterceptTargetArgs {
        interceptor,
        corridor_modifier: modifier,
        passing_team: &passing_team,
    };
    d6(intercept_target(board.game, &args))
}

#[must_use]
pub fn not_intercepted(board: &Board, thrower: &FieldPlayer, target: Square) -> f64 {
    let eligible = check_interceptions(&CheckInterceptionsArgs {
        from: thrower.at,
        target,
        opponents: board.theirs(),
        is_accurate: true,
    });
    let has_clouds = thrower.has(Skill::CloudBurster);
    let mut best: Table<TeamId, f64> = Table::default();
    for InterceptionAttempt { player, modifier } in eligible {
        let found = board.theirs().iter().find(|rival| rival.id == player);
        if let Some(rival) = found.filter(|rival| !has_clouds || rival.has(Skill::VeryLongLegs)) {
            let chance = chance_of(board, thrower, (rival, modifier));
            let known = best.get(rival.team).copied().unwrap_or(0.0);
            best.set(rival.team, known.max(chance));
        }
    }
    best.iter()
        .fold(1.0, |through, (_, risk)| through * (1.0 - risk))
}
