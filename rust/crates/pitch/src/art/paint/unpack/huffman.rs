use alloc::{boxed::Box, vec::Vec};

use super::{
    bits::{Backward, low_half, size},
    states::Shares,
};

const LONGEST: u32 = 11;
const CELLS: usize = 1 << LONGEST;
const MOST_WEIGHTS: usize = 255;
const BURST: usize = 5;

pub(super) struct Huffman {
    cells: Box<[u16; CELLS]>,
    shift: u32,
}

fn packed_weights(data: &[u8]) -> Option<Vec<u8>> {
    let (shares, rest) = Shares::read(data, 6)?;
    let states = shares.states(|symbol| Some((u32::from(symbol), 0)))?;
    let mut bits = Backward::new(rest)?;
    let (mut now, mut then) = (states.first(&mut bits), states.first(&mut bits));
    let mut weights = Vec::new();
    while weights.len() < MOST_WEIGHTS {
        weights.push(u8::try_from(now.base).ok()?);
        bits.refill();
        let is_last = now.is_beyond(&bits);
        let next = states.after(now, &mut bits);
        now = then;
        then = next;
        if is_last {
            weights.push(u8::try_from(now.base).ok()?);
            return Some(weights);
        }
    }
    None
}

fn span(weight: u8) -> u32 {
    (1 << weight.min(31)) >> 1
}

fn plain_weights(data: &[u8], count: usize) -> Vec<u8> {
    let halves = data.iter().flat_map(|byte| [byte >> 4, byte & 15]);
    halves.take(count).collect()
}

impl Huffman {
    pub(super) fn read(data: &[u8]) -> Option<(Self, &[u8])> {
        let (head, rest) = data.split_first()?;
        let head = usize::from(*head);
        let count = head.saturating_sub(127);
        let length = if count == 0 { head } else { count.div_ceil(2) };
        let (tree, rest) = rest.split_at_checked(length)?;
        let weights = if count == 0 {
            packed_weights(tree)?
        } else {
            plain_weights(tree, count)
        };
        Some((Self::from_weights(weights)?, rest))
    }

    fn first_cells(weights: &[u8]) -> Option<[usize; 13]> {
        let mut starts = [0; 13];
        for weight in weights {
            *starts.get_mut(usize::from(*weight) + 1)? += size(span(*weight));
        }
        let mut next = 0;
        for start in &mut starts {
            next += *start;
            *start = next;
        }
        Some(starts)
    }

    fn from_weights(mut weights: Vec<u8>) -> Option<Self> {
        let total: u32 = weights.iter().map(|weight| span(*weight)).sum();
        let longest = 32 - total.leading_zeros();
        if total == 0 || longest > LONGEST {
            return None;
        }
        let left = (1 << longest) - total;
        if !left.is_power_of_two() {
            return None;
        }
        weights.push(u8::try_from(left.trailing_zeros()).ok()? + 1);
        let longest_code = u8::try_from(longest).ok()? + 1;
        let mut cells = Box::new([0; CELLS]);
        let mut open = Self::first_cells(&weights)?;
        for (symbol, weight) in (0..=u8::MAX).zip(&weights) {
            let start = open.get_mut(usize::from(*weight))?;
            let end = *start + size(span(*weight));
            let entry = u16::from_le_bytes([longest_code - weight, symbol]);
            cells.get_mut(*start..end)?.fill(entry);
            *start = end;
        }
        let shift = 64 - longest;
        Some(Self { cells, shift })
    }

    #[inline]
    fn symbol(&self, bits: &mut Backward) -> u8 {
        let index = low_half(bits.top(self.shift)) & 2047;
        let cell = self.cells.get(usize::from(index)).copied();
        let [length, symbol] = cell.unwrap_or_default().to_le_bytes();
        bits.skip(u32::from(length));
        symbol
    }

    #[inline]
    fn burst(&self, bits: &mut Backward, out: &mut [u8; BURST]) {
        for byte in out {
            *byte = self.symbol(bits);
        }
        bits.refill();
    }

    fn finish(
        &self,
        mut bits: Backward,
        bursts: &mut [[u8; BURST]],
        last: &mut [u8],
    ) -> Option<()> {
        for burst in bursts {
            self.burst(&mut bits, burst);
        }
        for byte in last {
            *byte = self.symbol(&mut bits);
        }
        bits.is_read_out().then_some(())
    }

    pub(super) fn one_stream(&self, data: &[u8], out: &mut [u8]) -> Option<()> {
        let (bursts, last) = out.as_chunks_mut();
        self.finish(Backward::new(data)?, bursts, last)
    }

    pub(super) fn four_streams(&self, data: &[u8], out: &mut [u8]) -> Option<()> {
        let (jumps, data) = data.split_first_chunk::<6>()?;
        let mut lengths = jumps.as_chunks::<2>().0.iter();
        let mut length = || Some(usize::from(u16::from_le_bytes(*lengths.next()?)));
        let (first, data) = data.split_at_checked(length()?)?;
        let (second, data) = data.split_at_checked(length()?)?;
        let (third, fourth) = data.split_at_checked(length()?)?;
        let quarter = out.len().div_ceil(4);
        let mut parts = out.chunks_mut(quarter).map(<[u8]>::as_chunks_mut::<BURST>);
        let (out_a, last_a) = parts.next()?;
        let (out_b, last_b) = parts.next()?;
        let (out_c, last_c) = parts.next()?;
        let (out_d, last_d) = parts.next()?;
        let together = out_d.len();
        let (out_a, more_a) = out_a.split_at_mut_checked(together)?;
        let (out_b, more_b) = out_b.split_at_mut_checked(together)?;
        let (out_c, more_c) = out_c.split_at_mut_checked(together)?;
        let mut bits = (
            Backward::new(first)?,
            Backward::new(second)?,
            Backward::new(third)?,
            Backward::new(fourth)?,
        );
        for (((a, b), c), d) in out_a.iter_mut().zip(out_b).zip(out_c).zip(out_d) {
            self.burst(&mut bits.0, a);
            self.burst(&mut bits.1, b);
            self.burst(&mut bits.2, c);
            self.burst(&mut bits.3, d);
        }
        self.finish(bits.0, more_a, last_a)?;
        self.finish(bits.1, more_b, last_b)?;
        self.finish(bits.2, more_c, last_c)?;
        self.finish(bits.3, &mut [], last_d)
    }
}
