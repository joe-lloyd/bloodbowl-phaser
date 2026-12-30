use alloc::vec::Vec;

use crate::{
    square::Square,
    variants::{Barricade, Format, ObstacleKind},
};

const RULER_STEPS: i32 = 8;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum PitchEdge {
    SidelineWall,
    Crowd,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum PushLanding {
    Pitch,
    Crowd,
    Wall,
    Pit,
}

#[must_use]
pub fn is_on_pitch(format: &Format, square: Square) -> bool {
    format.layout.is_inside(square)
}

#[must_use]
pub fn obstacle_kind_at(format: &Format, square: Square) -> Option<ObstacleKind> {
    format.layout.obstacle_at(square)
}

#[must_use]
pub fn is_standable_square(format: &Format, square: Square) -> bool {
    format.layout.is_playable(square)
}

fn crosses(barricade: Barricade, from: Square, to: Square) -> bool {
    from.x.min(to.x) == barricade.after_column
        && from.x.abs_diff(to.x) == 1
        && barricade.rows.holds(from.y)
        && barricade.rows.holds(to.y)
}

#[must_use]
pub fn barricade_between(format: &Format, from: Square, to: Square) -> bool {
    format
        .layout
        .barricades
        .iter()
        .any(|&barricade| crosses(barricade, from, to))
}

#[must_use]
pub const fn edge_crossed(format: &Format, to: Square) -> PitchEdge {
    let is_over_end_line = to.x < 0 || to.x >= format.layout.cols;
    if format.layout.has_walled_sidelines && !is_over_end_line {
        PitchEdge::SidelineWall
    } else {
        PitchEdge::Crowd
    }
}

#[must_use]
pub const fn is_wall_square(format: &Format, square: Square) -> bool {
    let layout = format.layout;
    layout.has_walled_sidelines
        && square.x >= 0
        && square.x < layout.cols
        && (square.y == -1 || square.y == layout.rows)
}

fn rounded(value: f64, near: i32) -> i32 {
    let middle = f64::from(near);
    if value < middle - 0.5 {
        near.saturating_sub(1)
    } else if value >= middle + 0.5 {
        near.saturating_add(1)
    } else {
        near
    }
}

#[derive(Clone, Copy)]
struct Mark {
    step: i16,
    steps: i16,
}

fn along(start: i8, end: i8, mark: Mark) -> i32 {
    let (start, delta) = (i32::from(start), i32::from(end) - i32::from(start));
    let (step, steps) = (i32::from(mark.step), i32::from(mark.steps).max(1));
    let near = start + (2 * delta * step + steps).div_euclid(2 * steps);
    let share = f64::from(step) / f64::from(steps);
    rounded(f64::from(start) + f64::from(delta) * share, near)
}

#[must_use]
pub fn ruler_crosses_stall(format: &Format, from: Square, to: Square) -> bool {
    let is_stall = |kind| kind == Some(ObstacleKind::MarketStall);
    if !format
        .layout
        .obstacles
        .iter()
        .any(|obstacle| is_stall(Some(obstacle.kind)))
    {
        return false;
    }
    let Ok(steps) = i16::try_from(from.distance(to) * RULER_STEPS) else {
        return false;
    };
    (1..steps).any(|step| {
        let mark = Mark { step, steps };
        let square = Square::of(along(from.x, to.x, mark), along(from.y, to.y, mark));
        is_stall(obstacle_kind_at(format, square))
    })
}

#[must_use]
pub fn push_landing_at(format: &Format, from: Square, square: Square) -> PushLanding {
    if barricade_between(format, from, square) {
        PushLanding::Wall
    } else {
        landing_at(format, square)
    }
}

#[must_use]
pub fn landing_at(format: &Format, square: Square) -> PushLanding {
    if !is_on_pitch(format, square) {
        return match edge_crossed(format, square) {
            PitchEdge::SidelineWall => PushLanding::Wall,
            PitchEdge::Crowd => PushLanding::Crowd,
        };
    }
    match obstacle_kind_at(format, square) {
        None => PushLanding::Pitch,
        Some(ObstacleKind::SewerPit) => PushLanding::Pit,
        Some(ObstacleKind::MarketStall) => PushLanding::Wall,
    }
}

#[must_use]
pub fn is_open_push_square(format: &Format, from: Square, to: Square) -> bool {
    is_standable_square(format, to) && !barricade_between(format, from, to)
}

pub(crate) fn ring_around(from: Square, distance: i32) -> impl Iterator<Item = Square> {
    let furthest = distance.saturating_neg();
    (furthest..=distance)
        .flat_map(move |y| (furthest..=distance).map(move |x| (x, y)))
        .filter(move |(x, y)| x.abs().max(y.abs()) == distance)
        .map(move |(x, y)| {
            Square::of(
                from.column().saturating_add(x),
                from.row().saturating_add(y),
            )
        })
}

#[must_use]
pub fn free_neighbours(
    format: &Format,
    from: Square,
    is_occupied: impl Fn(Square) -> bool,
) -> Vec<Square> {
    ring_around(from, 1)
        .filter(|&square| is_standable_square(format, square) && !is_occupied(square))
        .collect()
}

#[must_use]
pub fn nearest_free_square(
    format: &Format,
    from: Square,
    is_occupied: impl Fn(Square) -> bool,
) -> Option<Square> {
    let reach = i32::from(format.layout.cols.max(format.layout.rows));
    (1..=reach)
        .flat_map(|distance| ring_around(from, distance))
        .find(|&square| is_standable_square(format, square) && !is_occupied(square))
}

#[cfg(test)]
mod tests {
    use alloc::vec::Vec;

    use super::{
        PushLanding::{self, Crowd, Pit, Pitch, Wall},
        is_wall_square, nearest_free_square, push_landing_at, ruler_crosses_stall,
    };
    use crate::{
        square::Square,
        state::words::{MatchType, Venue},
        variants::Format,
    };

    fn format(game_type: MatchType, venue: Venue) -> Format {
        Format::of(Some(game_type), Some(venue))
    }

    fn at((x, y): (i8, i8)) -> Square {
        Square::new(x, y)
    }

    type Push = ((i8, i8), (i8, i8), PushLanding);

    #[test]
    fn where_a_push_ends() {
        let sevens = format(MatchType::Sevens, Venue::Stadium);
        let street = format(MatchType::GutterBowl, Venue::GutterStreet);
        let sewer = format(MatchType::GutterBowl, Venue::GutterSewer);
        let table: [(Format, Push); 14] = [
            (sevens, ((0, 5), (0, 0), Pitch)),
            (sevens, ((18, 5), (19, 10), Pitch)),
            (sevens, ((0, 5), (-1, 5), Crowd)),
            (sevens, ((19, 5), (20, 5), Crowd)),
            (sevens, ((5, 0), (5, -1), Crowd)),
            (sevens, ((5, 10), (5, 11), Crowd)),
            (street, ((5, 0), (5, -1), Wall)),
            (street, ((5, 14), (5, 15), Wall)),
            (street, ((0, 0), (-1, -1), Crowd)),
            (street, ((25, 14), (26, 15), Crowd)),
            (street, ((3, 3), (4, 3), Wall)),
            (sewer, ((3, 3), (4, 3), Pit)),
            (street, ((11, 2), (12, 2), Wall)),
            (street, ((11, 2), (12, 3), Pitch)),
        ];
        for (format, (from, to, expected)) in table {
            assert_eq!(
                push_landing_at(&format, at(from), at(to)),
                expected,
                "{from:?} to {to:?}"
            );
        }
    }

    #[test]
    fn walls_stand_beside_the_pitch() {
        let street = format(MatchType::StreetBowl, Venue::Street);
        let table = [
            ((0, -1), true),
            ((25, 7), true),
            ((26, 7), false),
            ((-1, 7), false),
            ((5, 6), false),
            ((5, 8), false),
        ];
        for (square, expected) in table {
            assert_eq!(is_wall_square(&street, at(square)), expected, "{square:?}");
        }
        let sevens = format(MatchType::Sevens, Venue::Stadium);
        assert!(!is_wall_square(&sevens, at((5, -1))));
    }

    #[test]
    fn a_stall_blocks_the_ruler() {
        let street = format(MatchType::GutterBowl, Venue::GutterStreet);
        let sewer = format(MatchType::GutterBowl, Venue::GutterSewer);
        let table = [
            ((3, 3), (10, 3), true),
            ((3, 1), (10, 1), false),
            ((3, 6), (10, 6), false),
            ((3, 7), (4, 6), false),
            ((3, 6), (5, 4), true),
        ];
        for (from, to, expected) in table {
            let found = ruler_crosses_stall(&street, at(from), at(to));
            assert_eq!(found, expected, "{from:?} to {to:?}");
            assert!(!ruler_crosses_stall(&sewer, at(from), at(to)));
        }
    }

    #[test]
    fn the_nearest_free_square_is_searched_in_rings() {
        let sevens = format(MatchType::Sevens, Venue::Stadium);
        let from = at((0, 0));
        let taken: Vec<Square> = [(1, 0), (0, 1), (1, 1)].map(at).to_vec();
        assert_eq!(
            nearest_free_square(&sevens, from, |_| false),
            Some(at((1, 0)))
        );
        assert_eq!(
            nearest_free_square(&sevens, from, |square| taken.contains(&square)),
            Some(at((2, 0)))
        );
        assert_eq!(nearest_free_square(&sevens, from, |_| true), None);
    }
}
