use crate::square::Square;

pub const DIRS: [Square; 8] = [
    Square::new(0, -1),
    Square::new(1, -1),
    Square::new(1, 0),
    Square::new(1, 1),
    Square::new(0, 1),
    Square::new(-1, 1),
    Square::new(-1, 0),
    Square::new(-1, -1),
];

#[must_use]
pub const fn to_cardinal_index(dx: i32, dy: i32) -> usize {
    if dx != 0 && dx.unsigned_abs() >= dy.unsigned_abs() {
        return if dx > 0 { 2 } else { 6 };
    }
    match dy.signum() {
        1 => 4,
        -1 => 0,
        _ => 2,
    }
}

#[must_use]
pub const fn template_offset(roll: i32) -> i32 {
    match roll {
        ..=2 => -1,
        3..=4 => 0,
        5.. => 1,
    }
}

#[must_use]
pub fn template_direction(facing: usize, roll: i32) -> Option<Square> {
    let turned = i32::try_from(facing)
        .ok()?
        .checked_add(template_offset(roll))?;
    let place = usize::try_from(turned.rem_euclid(8)).ok()?;
    DIRS.get(place).copied()
}

#[cfg(test)]
mod tests {
    use super::{DIRS, to_cardinal_index};
    use crate::square::Square;

    #[test]
    fn diagonal_tie_uses_the_horizontal_direction() {
        assert_eq!(to_cardinal_index(1, 1), 2);
        assert_eq!(to_cardinal_index(-1, 1), 6);
        assert_eq!(DIRS.get(to_cardinal_index(1, 1)), Some(&Square::new(1, 0)));
        assert_eq!(
            DIRS.get(to_cardinal_index(-1, 1)),
            Some(&Square::new(-1, 0))
        );
    }

    #[test]
    fn vertical_direction_wins_when_it_is_longer() {
        assert_eq!(to_cardinal_index(1, 2), 4);
        assert_eq!(to_cardinal_index(-1, -2), 0);
    }
}
