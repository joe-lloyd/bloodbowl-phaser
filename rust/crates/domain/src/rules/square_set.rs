use crate::square::Square;

const ROWS: usize = 32;

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct SquareSet {
    rows: [u32; ROWS],
}

fn bit_of(square: Square) -> Option<(usize, u32)> {
    let row = usize::try_from(square.y).ok()?;
    let bit = 1_u32.checked_shl(u32::try_from(square.x).ok()?)?;
    Some((row, bit))
}

impl SquareSet {
    #[must_use]
    pub fn has(&self, square: Square) -> bool {
        bit_of(square)
            .is_some_and(|(row, bit)| self.rows.get(row).is_some_and(|held| held & bit != 0))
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

    pub fn insert(&mut self, square: Square) {
        let Some((row, bit)) = bit_of(square) else {
            return;
        };
        if let Some(held) = self.rows.get_mut(row) {
            *held |= bit;
        }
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
