use alloc::{boxed::Box, vec, vec::Vec};

use super::bits::{Backward, Forward, size};

const MOST_CELLS: usize = 512;

#[derive(Clone, Copy, Default)]
pub(super) struct Cell {
    pub(super) base: u32,
    next: u16,
    step: u8,
    pub(super) extra: u8,
}

impl Cell {
    pub(super) const fn is_beyond(self, bits: &Backward) -> bool {
        !bits.has(self.step)
    }
}

#[derive(Clone)]
pub(super) struct States {
    cells: Box<[Cell; MOST_CELLS]>,
    log: u32,
}

pub(super) struct Shares {
    log: u32,
    shares: Vec<i16>,
}

impl Shares {
    pub(super) fn known(log: u32, shares: &[i16]) -> Self {
        Self {
            log,
            shares: shares.to_vec(),
        }
    }

    pub(super) fn read(data: &[u8], most_log: u32) -> Option<(Self, &[u8])> {
        let mut bits = Forward::new(data);
        let log = bits.peek(4) + 5;
        bits.skip(4);
        if log > most_log {
            return None;
        }
        let mut shares = Vec::new();
        let mut left = 1_u32 << log;
        while left > 0 && shares.len() < 256 {
            let share = Self::next(&mut bits, left);
            left = left.checked_sub(u32::from(share.unsigned_abs()))?;
            shares.push(share);
            if share == 0 {
                Self::skip_empty(&mut bits, &mut shares);
            }
        }
        (left == 0 && shares.len() <= 256).then_some((Self { log, shares }, bits.rest()?))
    }

    fn next(bits: &mut Forward, left: u32) -> i16 {
        let width = 32 - (left + 1).leading_zeros();
        let value = bits.peek(width);
        let low = (1 << (width - 1)) - 1;
        let spare = (1 << width) - 1 - (left + 1);
        let (value, used) = if value & low < spare {
            (value & low, width - 1)
        } else if value > low {
            (value - spare, width)
        } else {
            (value, width)
        };
        bits.skip(used);
        i16::try_from(value).unwrap_or(0) - 1
    }

    fn skip_empty(bits: &mut Forward, shares: &mut Vec<i16>) {
        loop {
            let more = bits.peek(2);
            bits.skip(2);
            shares.resize(shares.len() + size(more), 0);
            if more != 3 || shares.len() > 256 {
                return;
            }
        }
    }

    fn spread(&self) -> Option<Vec<u8>> {
        let count = 1_usize << self.log;
        let mut symbols = vec![0; count];
        let mut top = count;
        for (symbol, share) in (0..=u8::MAX).zip(&self.shares) {
            if *share == -1 {
                top -= 1;
                *symbols.get_mut(top)? = symbol;
            }
        }
        let step = (count >> 1) + (count >> 3) + 3;
        let mut at = 0;
        for (symbol, share) in (0..=u8::MAX).zip(&self.shares) {
            for _ in 0..*share {
                *symbols.get_mut(at)? = symbol;
                at = (at + step) & (count - 1);
                while at >= top {
                    at = (at + step) & (count - 1);
                }
            }
        }
        Some(symbols)
    }

    pub(super) fn states(&self, meaning: impl Fn(u8) -> Option<(u32, u8)>) -> Option<States> {
        let mut seen: Vec<u32> = self
            .shares
            .iter()
            .map(|share| u32::from(share.unsigned_abs()))
            .collect();
        let mut cells = Box::new([Cell::default(); MOST_CELLS]);
        for (cell, symbol) in cells.iter_mut().zip(self.spread()?) {
            let count = seen.get_mut(usize::from(symbol))?;
            let step = self.log + count.leading_zeros() - 31;
            let next = (*count << step) - (1 << self.log);
            *count += 1;
            let (base, extra) = meaning(symbol)?;
            *cell = Cell {
                base,
                next: u16::try_from(next).ok()?,
                step: u8::try_from(step).ok()?,
                extra,
            };
        }
        let log = self.log;
        Some(States { cells, log })
    }
}

impl States {
    pub(super) fn always((base, extra): (u32, u8)) -> Self {
        let cell = Cell {
            base,
            extra,
            ..Cell::default()
        };
        Self {
            cells: Box::new([cell; MOST_CELLS]),
            log: 0,
        }
    }

    pub(super) fn first(&self, bits: &mut Backward) -> Cell {
        self.cell(bits.take(self.log))
    }

    #[inline]
    pub(super) fn after(&self, cell: Cell, bits: &mut Backward) -> Cell {
        self.cell(u32::from(cell.next).wrapping_add(bits.take(u32::from(cell.step))))
    }

    #[inline]
    fn cell(&self, state: u32) -> Cell {
        let cell = self.cells.get(size(state & 511));
        cell.copied().unwrap_or_default()
    }
}
