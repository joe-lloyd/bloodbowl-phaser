use alloc::vec::Vec;

use crate::{
    game::{Flow, Match, invalid_roll},
    ids::TeamId,
    rules::{
        pitch_squares::{
            PitchEdge, edge_crossed, is_on_pitch, is_standable_square, obstacle_kind_at,
        },
        scatter::{step_toward, stepped},
    },
    square::Square,
    variants::Format,
};

pub fn d8_offset(roll: i32) -> Flow<Square> {
    step_toward(roll).map_or_else(|| invalid_roll("No direction for D8 roll", roll), Ok)
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct LastSquareInArgs {
    pub from: Square,
    pub dir: Square,
    pub steps: i32,
}

#[must_use]
pub fn last_square_in(format: &Format, args: LastSquareInArgs) -> Square {
    let LastSquareInArgs { from, dir, steps } = args;
    (1..=steps)
        .map(|step| stepped(from, dir, step))
        .take_while(|&square| is_on_pitch(format, square))
        .last()
        .unwrap_or(from)
}

const fn wall_beside(format: &Format, from: Square) -> Option<Square> {
    let layout = format.layout;
    if !layout.has_walled_sidelines || from.x <= 0 || from.x >= layout.cols.saturating_sub(1) {
        return None;
    }
    if from.y <= 0 {
        return Some(Square::new(from.x, -1));
    }
    if from.y >= layout.rows.saturating_sub(1) {
        Some(Square::new(from.x, layout.rows))
    } else {
        None
    }
}

#[must_use]
pub fn leaves_by_wall(format: &Format, from: Square, toward: Option<Square>) -> Option<Square> {
    let Some(toward) = toward else {
        return wall_beside(format, from);
    };
    (edge_crossed(format, toward) == PitchEdge::SidelineWall).then_some(toward)
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct WallHit {
    pub from: Square,
    pub wall: Square,
    pub to: Square,
    pub distance: i32,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum RicochetFlight {
    Landed {
        landing: Square,
        hits: Vec<WallHit>,
    },
    Crowd {
        last_in: Square,
        exit: Square,
        hits: Vec<WallHit>,
    },
}

const MAX_RICOCHETS: usize = 12;

const fn away_from_wall(wall: Square, roll: i32) -> Option<Square> {
    let y = if wall.y < 0 { 1 } else { -1 };
    match roll {
        1 | 2 => Some(Square::new(-1, y)),
        3 | 4 => Some(Square::new(0, y)),
        5 | 6 => Some(Square::new(1, y)),
        _ => None,
    }
}

pub fn ricochet_flight(m: &mut Match, from: Square, wall: Square) -> Flow<RicochetFlight> {
    let mut hits = Vec::new();
    let mut at = from;
    let mut hit_wall = wall;
    for _ in 0..MAX_RICOCHETS {
        let roll = m.roll_d6("Wall Ricochet Direction", None)?;
        let Some(dir) = away_from_wall(hit_wall, roll) else {
            return invalid_roll("No ricochet direction for roll", roll);
        };
        let distance = m.roll_d6("Wall Ricochet Distance", None)?;
        let steps = distance.saturating_sub(1);
        let target = stepped(at, dir, steps);
        let last_in = last_square_in(
            &m.format,
            LastSquareInArgs {
                from: at,
                dir,
                steps,
            },
        );
        hits.push(WallHit {
            from: at,
            wall: hit_wall,
            to: last_in,
            distance,
        });
        if is_on_pitch(&m.format, target) {
            return Ok(RicochetFlight::Landed {
                landing: target,
                hits,
            });
        }
        let exit = last_in.plus(dir);
        if edge_crossed(&m.format, exit) == PitchEdge::Crowd {
            return Ok(RicochetFlight::Crowd {
                last_in,
                exit,
                hits,
            });
        }
        at = last_in;
        hit_wall = exit;
    }
    Ok(RicochetFlight::Landed { landing: at, hits })
}

fn first_clear_square(format: &Format, from: Square, dir: Square) -> Option<Square> {
    (1..=i32::from(i8::MAX))
        .map(|step| stepped(from, dir, step))
        .take_while(|&square| is_on_pitch(format, square))
        .find(|&square| is_standable_square(format, square))
}

const MAX_OBSTACLE_ROLLS: usize = 24;

pub fn settle_off_obstacle(m: &mut Match, square: Square) -> Flow<Square> {
    if obstacle_kind_at(&m.format, square).is_none() {
        return Ok(square);
    }
    for _ in 0..MAX_OBSTACLE_ROLLS {
        let dir = d8_offset(m.roll_d8("Ball Rolls Off the Obstacle", None)?)?;
        if let Some(clear) = first_clear_square(&m.format, square, dir) {
            return Ok(clear);
        }
    }
    Ok(square)
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct KickLanding {
    pub landing: Option<Square>,
    pub wall_hits: Vec<WallHit>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct SettleKickArgs {
    pub last_in: Square,
    pub to: Square,
    pub kicking_team: TeamId,
}

fn off_the_walls(m: &mut Match, args: SettleKickArgs) -> Flow<KickLanding> {
    let SettleKickArgs { last_in, to, .. } = args;
    let is_out = !is_on_pitch(&m.format, to);
    let wall = last_in.plus(to.minus(last_in).direction());
    if is_out && edge_crossed(&m.format, wall) == PitchEdge::Crowd {
        return Ok(KickLanding {
            landing: None,
            wall_hits: Vec::new(),
        });
    }
    if !is_out {
        return Ok(KickLanding {
            landing: Some(to),
            wall_hits: Vec::new(),
        });
    }
    Ok(match ricochet_flight(m, last_in, wall)? {
        RicochetFlight::Landed { landing, hits } => KickLanding {
            landing: Some(landing),
            wall_hits: hits,
        },
        RicochetFlight::Crowd { hits, .. } => KickLanding {
            landing: None,
            wall_hits: hits,
        },
    })
}

pub fn settle_kick(m: &mut Match, args: SettleKickArgs) -> Flow<KickLanding> {
    let KickLanding { landing, wall_hits } = off_the_walls(m, args)?;
    let Some(landing) = landing else {
        return Ok(KickLanding { landing, wall_hits });
    };
    let landing = settle_off_obstacle(m, landing)?;
    let is_touchback = m.frame(args.kicking_team)?.in_own_half(landing);
    Ok(KickLanding {
        landing: (!is_touchback).then_some(landing),
        wall_hits,
    })
}

#[must_use]
pub fn last_square_on_line(format: &Format, from: Square, to: Square) -> Square {
    last_square_in(
        format,
        LastSquareInArgs {
            from,
            dir: to.minus(from).direction(),
            steps: from.distance(to),
        },
    )
}

#[cfg(test)]
mod tests {
    use super::{last_square_on_line, leaves_by_wall};
    use crate::{
        square::Square,
        state::words::{MatchType, Venue},
        variants::Format,
    };

    fn at((x, y): (i8, i8)) -> Square {
        Square::new(x, y)
    }

    #[test]
    fn the_last_square_before_the_ball_leaves() {
        let table = [
            ((3, 3), (7, 3), (7, 3)),
            ((17, 5), (22, 5), (19, 5)),
            ((2, 2), (-3, -3), (0, 0)),
            ((0, 5), (-1, 5), (0, 5)),
            ((4, 4), (4, 4), (4, 4)),
        ];
        for (from, to, expected) in table {
            let found = last_square_on_line(&Format::of(None, None), at(from), at(to));
            assert_eq!(found, at(expected), "{from:?} to {to:?}");
        }
    }

    #[test]
    fn the_wall_a_ball_hits() {
        let street = Format::of(Some(MatchType::StreetBowl), Some(Venue::Street));
        let table = [
            ((5, 0), Some((5, -1)), Some((5, -1))),
            ((25, 6), Some((26, 7)), None),
            ((5, 0), None, Some((5, -1))),
            ((5, 6), None, Some((5, 7))),
            ((5, 1), None, None),
            ((5, 5), None, None),
            ((0, 0), None, None),
            ((1, 0), None, Some((1, -1))),
            ((24, 0), None, Some((24, -1))),
            ((25, 0), None, None),
        ];
        for (from, toward, expected) in table {
            let found = leaves_by_wall(&street, at(from), toward.map(at));
            assert_eq!(found, expected.map(at), "{from:?} to {toward:?}");
        }
        let sevens = Format::of(None, None);
        assert_eq!(leaves_by_wall(&sevens, at((5, 0)), None), None);
    }
}
