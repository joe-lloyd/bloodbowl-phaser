use alloc::vec::Vec;

use crate::{
    rules::{
        jump::{may_jump_anything, push_back_squares},
        square_set::SquareSet,
    },
    square::Square,
    state::{player::Player, words::Status},
    variants::Format,
};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum MoveReach {
    Walk,
    Step,
    Jump,
}

#[derive(Clone)]
pub struct Ground {
    open: SquareSet,
    downed: Vec<Square>,
    takeoff: SquareSet,
}

impl Ground {
    #[must_use]
    pub fn of<'a>(format: &Format, players: impl Iterator<Item = &'a Player>) -> Self {
        let mut taken = SquareSet::default();
        let mut downed = Vec::new();
        for player in players {
            let Some(at) = player.at else {
                continue;
            };
            taken.insert(at);
            if player.is(Status::Prone) || player.is(Status::Stunned) {
                downed.push(at);
            }
        }
        Self {
            open: SquareSet::standable(format).without(&taken),
            takeoff: downed.iter().copied().collect::<SquareSet>().beside(),
            downed,
        }
    }

    fn jumps_over(&self, from: Square, start: Square) -> impl Iterator<Item = Square> {
        self.downed
            .iter()
            .copied()
            .filter(move |over| *over != start && over.is_beside(from))
    }

    fn landings(&self, front: SquareSet, start: Square) -> SquareSet {
        let takeoffs = front & self.takeoff;
        let landings = takeoffs.iter().flat_map(|from| {
            self.jumps_over(from, start)
                .flat_map(move |over| push_back_squares(from, over))
        });
        landings.collect()
    }
}

#[derive(Clone, Copy)]
pub struct Runner<'a> {
    pub player: &'a Player,
    pub start: Square,
    pub squares: i32,
}

#[must_use]
pub fn reach_with_jumps(format: &Format, ground: &Ground, runner: Runner) -> SquareSet {
    distances((format, ground), runner, |_, _| {})
}

pub(crate) fn distances(
    (format, ground): (&Format, &Ground),
    runner: Runner,
    mut arrived: impl FnMut(i32, SquareSet),
) -> SquareSet {
    let Runner {
        player,
        start,
        squares,
    } = runner;
    let standable = may_jump_anything(player).then(|| SquareSet::standable(format));
    let start_set: SquareSet = [start].into_iter().collect();
    let (mut seen, mut front) = (start_set, start_set);
    let mut landed = SquareSet::default();
    for cost in 1..=squares {
        let jumped = standable.map_or_else(
            || ground.landings(front, start),
            |standable| front.leap_landings(&standable),
        );
        front = (front.beside() & ground.open | landed).without(&seen);
        arrived(cost, front);
        seen = seen | front;
        landed = jumped & ground.open;
        if front.is_empty() && landed.is_empty() {
            break;
        }
    }
    seen.without(&start_set)
}

#[cfg(test)]
mod tests {
    use super::push_back_squares;
    use crate::{rules::square_set::SquareSet, square::Square, variants::Format};

    fn by_square(front: SquareSet, standable: SquareSet) -> SquareSet {
        let landings = front.iter().flat_map(|from| {
            from.around()
                .filter(|&over| standable.has(over))
                .flat_map(move |over| push_back_squares(from, over))
        });
        landings.collect()
    }

    #[test]
    fn leaps_match_all_takeoffs_and_directions_including_both_edges() {
        let squares = || (0..24).flat_map(|y| (0..32).map(move |x| Square::new(x, y)));
        for from in squares() {
            let single = SquareSet::from_iter([from]);
            for over in from.around() {
                let across = SquareSet::from_iter([over]);
                assert_eq!(
                    single.leap_landings(&across),
                    by_square(single, across),
                    "{from:?} over {over:?}"
                );
            }
        }
        let front = SquareSet::from_iter(squares().filter(|s| s.x % 3 == s.y % 2));
        let open = SquareSet::from_iter(squares().filter(|s| (s.x + s.y) % 3 != 0));
        assert_eq!(front.leap_landings(&open), by_square(front, open));
    }

    #[test]
    fn a_set_counts_every_square_of_the_pitch_once() {
        let open = SquareSet::standable(&Format::of(None, None));
        assert_eq!(open.iter().count(), 20 * 11);
        assert!(open.has(Square::new(19, 10)) && !open.has(Square::new(20, 0)));
    }
}
