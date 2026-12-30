use core::ops::{BitAnd, BitOr};

use crate::{
    square::Square,
    variants::{Format, Span},
};

const ROWS: usize = 24;

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct SquareSet {
    rows: [u32; ROWS],
}

fn bit_of(square: Square) -> Option<(usize, u32)> {
    let row = usize::try_from(square.y).ok()?;
    let bit = 1_u32.checked_shl(u32::try_from(square.x).ok()?)?;
    Some((row, bit))
}

fn bits_before(column: i8) -> u32 {
    let first = u32::try_from(column).unwrap_or(0);
    1_u32.checked_shl(first).unwrap_or(0).wrapping_sub(1)
}

fn bits_of(columns: Span) -> u32 {
    bits_before(columns.max.saturating_add(1)) & !bits_before(columns.min)
}

fn sideways(from: u32, over: u32) -> u32 {
    let right = (from << 1) & over;
    let left = (from >> 1) & over;
    (right << 1) | (left >> 1)
}

fn forward(from: u32, over: u32) -> u32 {
    let straight = from & over;
    let diagonal = ((from << 1) | (from >> 1)) & over;
    straight | (straight << 1) | (straight >> 1) | diagonal | sideways(from, over)
}

struct Columns(u32);

impl Iterator for Columns {
    type Item = i8;

    fn next(&mut self) -> Option<i8> {
        let column = i8::try_from(self.0.trailing_zeros())
            .ok()
            .filter(|_| self.0 != 0);
        self.0 &= self.0.wrapping_sub(1);
        column
    }
}

impl SquareSet {
    #[must_use]
    pub fn standable(format: &Format) -> Self {
        let layout = format.layout;
        let mut open = Self::default();
        let across = bits_of(Span::new(0, layout.cols.saturating_sub(1)));
        for (row, held) in (0..layout.rows).zip(&mut open.rows) {
            let closed = layout
                .off_pitch
                .iter()
                .chain(layout.obstacles.iter().map(|obstacle| &obstacle.area))
                .filter(|area| area.rows.holds(row));
            *held = closed.fold(across, |open, area| open & !bits_of(area.columns));
        }
        open
    }

    #[must_use]
    pub fn has(&self, square: Square) -> bool {
        bit_of(square)
            .is_some_and(|(row, bit)| self.rows.get(row).is_some_and(|held| held & bit != 0))
    }

    #[must_use]
    pub fn is_empty(&self) -> bool {
        self.rows.iter().all(|row| *row == 0)
    }

    #[must_use]
    pub fn beside(&self) -> Self {
        let mut near = Self::default();
        let above = core::iter::once(0).chain(self.rows);
        let below = self.rows.into_iter().skip(1).chain([0]);
        for (((into, own), above), below) in
            near.rows.iter_mut().zip(self.rows).zip(above).zip(below)
        {
            let around = own | above | below;
            *into = (around << 1) | (around >> 1) | above | below;
        }
        near
    }

    fn row(&self, y: usize) -> u32 {
        self.rows.get(y).copied().unwrap_or_default()
    }

    fn extend_row(&mut self, y: usize, bits: u32) {
        if let Some(row) = self.rows.get_mut(y) {
            *row |= bits;
        }
    }

    #[must_use]
    pub(crate) fn leap_landings(&self, standable: &Self) -> Self {
        let mut landed = Self::default();
        for (y, &over) in standable.rows.iter().enumerate() {
            let above = y.wrapping_sub(1);
            let below = y.saturating_add(1);
            let from_above = self.row(above);
            let from_below = self.row(below);
            let across = sideways(self.row(y), over);
            landed.extend_row(above, across | forward(from_below, over));
            landed.extend_row(y, across | sideways(from_above | from_below, over));
            landed.extend_row(below, across | forward(from_above, over));
        }
        landed
    }

    #[must_use]
    pub fn without(mut self, other: &Self) -> Self {
        for (own, other) in self.rows.iter_mut().zip(other.rows) {
            *own &= !other;
        }
        self
    }

    pub fn insert(&mut self, square: Square) {
        let Some((row, bit)) = bit_of(square) else {
            return;
        };
        if let Some(held) = self.rows.get_mut(row) {
            *held |= bit;
        }
    }

    pub fn iter(&self) -> impl Iterator<Item = Square> {
        (0..)
            .zip(self.rows)
            .flat_map(|(y, row)| Columns(row).map(move |x| Square { x, y }))
    }
}

impl BitOr for SquareSet {
    type Output = Self;

    fn bitor(mut self, other: Self) -> Self {
        for (own, other) in self.rows.iter_mut().zip(other.rows) {
            *own |= other;
        }
        self
    }
}

impl BitAnd for SquareSet {
    type Output = Self;

    fn bitand(mut self, other: Self) -> Self {
        for (own, other) in self.rows.iter_mut().zip(other.rows) {
            *own &= other;
        }
        self
    }
}

impl FromIterator<Square> for SquareSet {
    fn from_iter<I: IntoIterator<Item = Square>>(squares: I) -> Self {
        let mut set = Self::default();
        for square in squares {
            set.insert(square);
        }
        set
    }
}

#[cfg(test)]
mod tests {
    use super::{Square, SquareSet};

    fn squares() -> impl Iterator<Item = Square> {
        (0..24).flat_map(|y| (0..32).map(move |x| Square::new(x, y)))
    }

    #[test]
    fn every_square_has_exactly_the_neighbours_inside_the_grid() {
        for centre in squares() {
            let single = SquareSet::from_iter([centre]);
            let neighbours = single.beside();
            let expected = squares().filter(|square| centre.is_beside(*square));
            assert!(neighbours.iter().eq(expected));
            assert!((single & neighbours).is_empty());
            assert_eq!((single | neighbours).without(&neighbours), single);
        }
    }

    #[test]
    fn overlapping_sets_obey_membership_on_every_row_and_column() {
        let left = SquareSet::from_iter(squares().filter(|square| square.x % 2 == 0));
        let top = SquareSet::from_iter(squares().filter(|square| square.y % 3 == 0));
        let union = left | top;
        let common = left & top;
        let rest = left.without(&top);
        for square in squares() {
            let even = square.x % 2 == 0;
            let third = square.y % 3 == 0;
            assert_eq!(union.has(square), even || third);
            assert_eq!(common.has(square), even && third);
            assert_eq!(rest.has(square), even && !third);
        }
        assert_eq!(rest | common, left);
        assert!(!common.is_empty());
    }
}
