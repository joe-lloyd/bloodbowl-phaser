use alloc::format;

use crate::{
    game::{Flow, Match, fault},
    operations::throw_in_template::{template_direction, to_cardinal_index},
    rules::pitch_squares::{
        is_on_pitch, is_standable_square, is_wall_square, nearest_free_square, obstacle_kind_at,
    },
    square::Square,
    variants::{Format, ObstacleKind},
};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct WallStrike {
    pub before: Square,
    pub wall: Square,
}

fn hard_square(format: &Format, square: Square) -> bool {
    is_wall_square(format, square)
        || obstacle_kind_at(format, square) == Some(ObstacleKind::MarketStall)
}

#[must_use]
pub fn first_wall_on_path(format: &Format, start: Square, path: &[Square]) -> Option<WallStrike> {
    let mut before = start;
    for &square in path {
        if hard_square(format, square) {
            return Some(WallStrike {
                before,
                wall: square,
            });
        }
        if !is_on_pitch(format, square) {
            return None;
        }
        before = square;
    }
    None
}

fn can_land_on(format: &Format, square: Square) -> bool {
    is_standable_square(format, square)
        || obstacle_kind_at(format, square) == Some(ObstacleKind::SewerPit)
}

pub fn push_off_wall(m: &mut Match, strike: WallStrike) -> Flow<Square> {
    let away = strike.before.minus(strike.wall);
    let facing = to_cardinal_index(away.column(), away.row());
    let roll = m.roll_d6("Push Off the Wall Direction", None)?;
    let Some(direction) = template_direction(facing, roll) else {
        return fault(format!("No direction for roll {roll}"));
    };
    let mut at = strike.before;
    for _ in 0..m.roll_d3("Push Off the Wall Distance", None)? {
        let next = at.plus(direction);
        if !can_land_on(&m.format, next) {
            break;
        }
        at = next;
    }
    Ok(at)
}

#[must_use]
pub fn clear_of_stalls(format: &Format, square: Square) -> Square {
    if obstacle_kind_at(format, square) == Some(ObstacleKind::MarketStall) {
        clear_of_obstacles(format, square)
    } else {
        square
    }
}

#[must_use]
pub fn clear_of_obstacles(format: &Format, square: Square) -> Square {
    if obstacle_kind_at(format, square).is_none() {
        return square;
    }
    nearest_free_square(format, square, |_| false).unwrap_or(square)
}
