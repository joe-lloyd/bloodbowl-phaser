use alloc::vec::Vec;

use crate::{
    game::{Flow, Match},
    ids::TeamId,
    rules::scatter::{d8_offset, scatter_path},
    square::Square,
    variants::KickDeviation,
};

pub fn bounce(m: &mut Match, position: Square) -> Flow<Square> {
    let direction = m.roll_d8("Bounce", None)?;
    d8_offset(position, direction, 1)
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct ScatterArgs {
    pub position: Square,
    pub roll_type: &'static str,
    pub squares: usize,
}

pub fn scatter(m: &mut Match, args: ScatterArgs) -> Flow<Vec<Square>> {
    let directions = m.roll_multiple_d8(args.roll_type, args.squares, None)?;
    scatter_path(&m.format, args.position, &directions)
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct DeviateArgs {
    pub position: Square,
    pub use_kick_d3: bool,
    pub team: Option<TeamId>,
}

fn kick_distance(m: &mut Match, team: Option<TeamId>) -> Flow<i32> {
    match m.format.rules.kick_deviation {
        KickDeviation::D6 => m.roll_d6("Kickoff Deviate Distance", team),
        KickDeviation::LowerOf2D6 => m.roll_lower_of_2d6("Kickoff Deviate Distance", team),
    }
}

pub fn deviate(m: &mut Match, args: DeviateArgs) -> Flow<Square> {
    let DeviateArgs {
        position,
        use_kick_d3,
        team,
    } = args;
    let direction = m.roll_d8("Kickoff Deviate Direction", team)?;
    let distance = if use_kick_d3 {
        m.roll_d3("Kickoff Deviate Distance (Kick)", team)?
    } else {
        kick_distance(m, team)?
    };
    d8_offset(position, direction, distance)
}
