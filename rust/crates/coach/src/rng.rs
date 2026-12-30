const STEP: u32 = 0x6d2b_79f5;
const RANGE: f64 = 4_294_967_296.0;
const MOST_SEEDS: u32 = 2_147_483_647;
const SEED_SPREAD: u32 = 0x9e37_79b1;
const FRACTION_BITS: u64 = 52;
const EXPONENT_OF_ONE: u64 = 1023;

fn whole_part(value: f64) -> u32 {
    let bits = value.to_bits();
    let Some(power) = (bits >> FRACTION_BITS).checked_sub(EXPONENT_OF_ONE) else {
        return 0;
    };
    let digits = (bits & ((1 << FRACTION_BITS) - 1)) | (1 << FRACTION_BITS);
    let shift = u32::try_from(FRACTION_BITS.saturating_sub(power)).unwrap_or(0);
    u32::try_from(digits >> shift).unwrap_or(0)
}

#[must_use]
pub fn sample_seed(base: u32, sample: usize) -> u32 {
    let place = u32::try_from(sample).unwrap_or(0).wrapping_add(1);
    ((base ^ place).wrapping_mul(SEED_SPREAD) % MOST_SEEDS).max(1)
}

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
        let mixed =
            mixed ^ mixed.wrapping_add((mixed ^ (mixed >> 7)).wrapping_mul(mixed | 0b11_1101));
        mixed ^ (mixed >> 14)
    }

    pub fn draw(&mut self) -> f64 {
        f64::from(self.bits()) / RANGE
    }

    pub fn int(&mut self, limit: usize) -> usize {
        let limit = u64::try_from(limit).unwrap_or(0) & 0x000f_ffff;
        usize::try_from((u64::from(self.bits()) * limit) >> 32).unwrap_or(0)
    }

    pub fn seed(&mut self) -> u32 {
        whole_part(self.draw() * f64::from(MOST_SEEDS))
    }

    pub fn pick<'a, T>(&mut self, items: &'a [T]) -> Option<&'a T> {
        if items.is_empty() {
            None
        } else {
            items.get(self.int(items.len()))
        }
    }
}

#[cfg(test)]
mod tests {
    use super::{CoachRng, sample_seed, whole_part};

    #[test]
    fn draws_what_the_typescript_generator_draws() {
        let mut rng = CoachRng::new(7000);
        let drawn = [rng.draw(), rng.draw(), rng.draw()].map(f64::to_bits);
        assert_eq!(
            drawn,
            [
                0x3fef_b01e_0320_0000,
                0x3fe5_a30e_e5c0_0000,
                0x3fe4_31db_1c80_0000
            ]
        );
        assert_eq!(
            (0..5).map(|_| rng.int(37)).collect::<alloc::vec::Vec<_>>(),
            [13, 20, 36, 4, 13]
        );
    }

    #[test]
    fn cuts_the_fraction_like_math_floor() {
        assert_eq!(
            [0.0, 0.99, 1.0, 1.5, 7.999, 2_147_483_646.75].map(whole_part),
            [0, 0, 1, 1, 7, 2_147_483_646]
        );
    }

    #[test]
    fn spreads_seeds_like_the_typescript_search() {
        assert_eq!(
            [
                sample_seed(7000, 0),
                sample_seed(7000, 1),
                sample_seed(123_456_789, 23)
            ],
            SEEDS
        );
    }

    const SEEDS: [u32; 3] = [1_528_756_618, 2_035_708_730, 237_955_838];
}
