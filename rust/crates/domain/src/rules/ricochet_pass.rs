use alloc::vec::Vec;

use crate::{
    game::{Flow, Match},
    rules::{
        ball_flight::d8_offset,
        pitch_squares::{is_on_pitch, is_wall_square, obstacle_kind_at},
    },
    square::Square,
    variants::{Format, ObstacleKind},
};

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct RicochetPath {
    pub wall: Square,
    pub path: Vec<Square>,
    pub last: Square,
    pub exit: Option<Square>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct RicochetPathArgs {
    pub from: Square,
    pub wall: Square,
    pub accurate: bool,
}

fn missed_wall(m: &mut Match, wall: Square) -> Flow<Square> {
    let roll = m.roll_d6("Ricochet Pass Miss", None)?;
    let is_top = wall.y < 0;
    let shift = if (roll <= 3) == is_top { 1 } else { -1 };
    let last_column = m.format.layout.cols.saturating_sub(1);
    Ok(Square::new(
        wall.x.saturating_add(shift).max(0).min(last_column),
        wall.y,
    ))
}

fn is_stall(format: &Format, square: Square) -> bool {
    obstacle_kind_at(format, square) == Some(ObstacleKind::MarketStall)
}

fn deflect(format: &Format, at: Square, dir: Square) -> Square {
    let next = at.plus(dir);
    if is_wall_square(format, next) {
        return Square::new(dir.x, dir.y.saturating_neg());
    }
    if is_stall(format, next) {
        return Square::new(dir.x.saturating_neg(), dir.y.saturating_neg());
    }
    dir
}

fn last_of(format: &Format, path: &[Square], wall: Square) -> Square {
    let beside = if wall.y < 0 {
        0
    } else {
        format.layout.rows.saturating_sub(1)
    };
    path.last().copied().unwrap_or(Square::new(wall.x, beside))
}

pub fn ricochet_path(m: &mut Match, args: RicochetPathArgs) -> Flow<RicochetPath> {
    let wall = if args.accurate {
        args.wall
    } else {
        missed_wall(m, args.wall)?
    };
    let toward = wall.minus(args.from).direction();
    let mut dir = Square::new(toward.x, toward.y.saturating_neg());
    let distance = m.roll_d6("Ricochet Pass Distance", None)?;
    let mut path = Vec::new();
    let mut at = wall;
    let mut exit = None;
    for step in 0..distance {
        if step > 0 {
            dir = deflect(&m.format, at, dir);
        }
        let next = at.plus(dir);
        exit = (!is_on_pitch(&m.format, next)).then_some(next);
        if exit.is_some() || is_stall(&m.format, next) {
            break;
        }
        at = next;
        path.push(at);
    }
    let last = last_of(&m.format, &path, wall);
    Ok(RicochetPath {
        wall,
        path,
        last,
        exit,
    })
}

pub fn ricochet_drop(m: &mut Match, flight: &RicochetPath) -> Flow<Square> {
    if let Some(exit) = flight.exit {
        return Ok(exit);
    }
    Ok(flight.last.plus(d8_offset(m.roll_d8("Scatter", None)?)?))
}
