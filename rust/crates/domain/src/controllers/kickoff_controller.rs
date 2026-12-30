use alloc::vec::Vec;

use crate::{
    controllers::ball_movement_controller::{DeviateArgs, deviate},
    game::{Flow, Match},
    ids::TeamId,
    rules::ball_flight::{SettleKickArgs, WallHit, last_square_on_line, settle_kick},
    square::Square,
};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct CalculateKickDestinationArgs {
    pub target: Square,
    pub kicking_team: TeamId,
    pub use_kick_d3: bool,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct KickDestination {
    pub final_square: Square,
    pub is_touchback: bool,
    pub wall_hits: Vec<WallHit>,
}

pub fn calculate_kick_destination(
    m: &mut Match,
    args: CalculateKickDestinationArgs,
) -> Flow<KickDestination> {
    let CalculateKickDestinationArgs {
        target,
        kicking_team,
        use_kick_d3,
    } = args;
    let to = deviate(
        m,
        DeviateArgs {
            position: target,
            use_kick_d3,
            team: Some(kicking_team),
        },
    )?;
    let last_in = last_square_on_line(&m.format, target, to);
    let kick = settle_kick(
        m,
        SettleKickArgs {
            last_in,
            to,
            kicking_team,
        },
    )?;
    Ok(KickDestination {
        final_square: kick.landing.unwrap_or(to),
        is_touchback: kick.landing.is_none(),
        wall_hits: kick.wall_hits,
    })
}
