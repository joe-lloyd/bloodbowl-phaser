use alloc::{format, vec::Vec};

use crate::{
    game::{Flow, fault},
    rules::pitch_squares::is_on_pitch,
    square::Square,
    variants::Format,
};

pub const D8_DIRECTIONS: [i32; 8] = [1, 2, 3, 4, 5, 6, 7, 8];

pub(crate) const fn step_toward(direction: i32) -> Option<Square> {
    let (x, y) = match direction {
        1 => (-1, -1),
        2 => (0, -1),
        3 => (1, -1),
        4 => (-1, 0),
        5 => (1, 0),
        6 => (-1, 1),
        7 => (0, 1),
        8 => (1, 1),
        _ => return None,
    };
    Some(Square::new(x, y))
}

pub fn d8_step(direction: i32) -> Flow<Square> {
    step_toward(direction).map_or_else(|| fault(format!("Invalid D8 direction: {direction}")), Ok)
}

pub(crate) fn stepped(from: Square, direction: Square, times: i32) -> Square {
    Square::of(
        from.column() + direction.column() * times,
        from.row() + direction.row() * times,
    )
}

pub fn d8_offset(from: Square, direction: i32, distance: i32) -> Flow<Square> {
    Ok(stepped(from, d8_step(direction)?, distance))
}

pub fn scatter_path(format: &Format, from: Square, directions: &[i32]) -> Flow<Vec<Square>> {
    let mut path = Vec::with_capacity(directions.len());
    let mut at = from;
    for &direction in directions {
        at = d8_offset(at, direction, 1)?;
        path.push(at);
        if !is_on_pitch(format, at) {
            break;
        }
    }
    Ok(path)
}
