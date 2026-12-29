const STEP: u32 = 0x6d2b_79f5;
const RANGE: f64 = 4_294_967_296.0;

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct CoachRng {
    state: u32,
}

impl CoachRng {
    #[must_use]
    pub const fn new(seed: u32) -> Self {
        Self { state: seed }
    }

    const fn bits(&mut self) -> u32 {
        self.state = self.state.wrapping_add(STEP);
        let first = self.state;
        let mixed = (first ^ (first >> 15)).wrapping_mul(first | 1);
        let mixed = mixed ^ mixed.wrapping_add((mixed ^ (mixed >> 7)).wrapping_mul(mixed | 0b11_1101));
        mixed ^ (mixed >> 14)
    }

    pub fn draw(&mut self) -> f64 {
        f64::from(self.bits()) / RANGE
    }

    pub fn int(&mut self, limit: usize) -> usize {
        let limit = u64::try_from(limit).unwrap_or(0) & 0x000f_ffff;
        usize::try_from((u64::from(self.bits()) * limit) >> 32).unwrap_or(0)
    }

    pub fn pick<'a, T>(&mut self, items: &'a [T]) -> Option<&'a T> {
        if items.is_empty() { None } else { items.get(self.int(items.len())) }
    }
}

#[cfg(test)]
mod tests {
    use super::CoachRng;

    #[test]
    fn draws_what_the_typescript_generator_draws() {
        let mut rng = CoachRng::new(7000);
        let drawn = [rng.draw(), rng.draw(), rng.draw()].map(f64::to_bits);
        assert_eq!(drawn, [0x3fef_b01e_0320_0000, 0x3fe5_a30e_e5c0_0000, 0x3fe4_31db_1c80_0000]);
        assert_eq!((0..5).map(|_| rng.int(37)).collect::<alloc::vec::Vec<_>>(), [13, 20, 36, 4, 13]);
    }
}
