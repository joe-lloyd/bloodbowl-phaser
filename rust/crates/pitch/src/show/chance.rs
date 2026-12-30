use core::cell::Cell;

const FALLBACK_SEED: u32 = 0x9e37_79b9;

pub(super) struct Chance(Cell<u32>);

impl Chance {
    pub(super) const fn new(seed: u32) -> Self {
        Self(Cell::new(if seed == 0 { FALLBACK_SEED } else { seed }))
    }

    pub(super) fn next(&self) -> f64 {
        let mut state = self.0.get();
        state ^= state << 13;
        state ^= state >> 17;
        state ^= state << 5;
        self.0.set(state);
        f64::from(state) / (f64::from(u32::MAX) + 1.0)
    }
}
