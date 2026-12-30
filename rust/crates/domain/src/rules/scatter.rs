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
    let moved = |start: i32, step: i32| start.saturating_add(step.saturating_mul(times));
    Square::of(
        moved(from.column(), direction.column()),
        moved(from.row(), direction.row()),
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

#[cfg(test)]
mod tests {
    use alloc::vec::Vec;

    use super::{D8_DIRECTIONS, d8_offset, scatter_path};
    use crate::{square::Square, variants::Format};

    #[test]
    fn the_eight_directions() {
        let squares: Vec<(i8, i8)> = D8_DIRECTIONS
            .into_iter()
            .filter_map(|direction| d8_offset(Square::new(5, 5), direction, 2).ok())
            .map(|square| (square.x, square.y))
            .collect();
        assert_eq!(
            squares,
            [
                (3, 3),
                (5, 3),
                (7, 3),
                (3, 5),
                (7, 5),
                (3, 7),
                (5, 7),
                (7, 7)
            ]
        );
        assert!(d8_offset(Square::new(5, 5), 9, 1).is_err());
    }

    #[test]
    fn a_scatter_stops_at_the_first_square_off_the_pitch() {
        let format = Format::of(None, None);
        let path = scatter_path(&format, Square::new(1, 5), &[4, 4, 5]).ok();
        assert_eq!(
            path,
            Some(Vec::from([Square::new(0, 5), Square::new(-1, 5)]))
        );
    }
}
