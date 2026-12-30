pub(super) const fn low_half(word: u64) -> u16 {
    let [first, second, ..] = word.to_le_bytes();
    u16::from_le_bytes([first, second])
}

pub(super) const fn low_word(word: u64) -> u32 {
    let [first, second, third, fourth, ..] = word.to_le_bytes();
    u32::from_le_bytes([first, second, third, fourth])
}

pub(super) fn size(count: u32) -> usize {
    usize::try_from(count).unwrap_or(usize::MAX)
}

#[derive(Clone, Copy)]
pub(super) struct Backward<'a> {
    data: &'a [u8],
    left: u32,
    hold: u64,
}

impl<'a> Backward<'a> {
    pub(super) fn new(data: &'a [u8]) -> Option<Self> {
        let last = data.last().filter(|last| **last != 0)?;
        let bits = u32::try_from(data.len()).ok()?.checked_mul(8)?;
        let left = bits - last.leading_zeros() - 1;
        let mut bits = Self {
            data,
            left,
            hold: 0,
        };
        bits.refill();
        Some(bits)
    }

    #[inline]
    pub(super) fn refill(&mut self) {
        let end = self.left.wrapping_add(7) >> 3;
        let word = end
            .checked_sub(8)
            .and_then(|start| self.data.get(size(start)..)?.first_chunk::<8>());
        let word = word.map_or_else(|| self.first_bytes(end), |bytes| u64::from_le_bytes(*bytes));
        self.hold = word.wrapping_shl((end << 3).wrapping_sub(self.left));
    }

    fn first_bytes(&self, end: u32) -> u64 {
        let mut word = [0; 8];
        let bytes = self.data.get(..size(end)).unwrap_or_default();
        for (to, from) in word.iter_mut().rev().zip(bytes.iter().rev()) {
            *to = *from;
        }
        u64::from_le_bytes(word)
    }

    #[inline]
    pub(super) const fn top(&self, shift: u32) -> u64 {
        self.hold.wrapping_shr(shift)
    }

    #[inline]
    pub(super) const fn skip(&mut self, count: u32) {
        self.hold = self.hold.wrapping_shl(count);
        self.left = self.left.wrapping_sub(count);
    }

    #[inline]
    pub(super) const fn take(&mut self, count: u32) -> u32 {
        let value = (self.hold >> 1).wrapping_shr(63_u32.wrapping_sub(count));
        self.skip(count);
        low_word(value)
    }

    pub(super) const fn has(&self, count: u8) -> bool {
        let [least, ..] = self.left.to_le_bytes();
        self.left > 255 || least >= count
    }

    pub(super) const fn is_read_out(&self) -> bool {
        self.left == 0
    }
}

pub(super) struct Forward<'a> {
    data: &'a [u8],
    at: u32,
}

impl<'a> Forward<'a> {
    pub(super) const fn new(data: &'a [u8]) -> Self {
        Self { data, at: 0 }
    }

    pub(super) fn peek(&self, count: u32) -> u32 {
        let bytes = self.data.get(size(self.at >> 3)..).unwrap_or_default();
        let mut word = [0; 8];
        for (to, from) in word.iter_mut().zip(bytes) {
            *to = *from;
        }
        let word = u64::from_le_bytes(word) >> (self.at & 7);
        low_word(word) & ((1 << count) - 1)
    }

    pub(super) const fn skip(&mut self, count: u32) {
        self.at = self.at.saturating_add(count);
    }

    pub(super) fn rest(&self) -> Option<&'a [u8]> {
        self.data.get(size(self.at.div_ceil(8))..)
    }
}
