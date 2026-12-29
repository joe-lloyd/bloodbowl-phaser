const STEP: u32 = 0x6d2b_79f5;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Dice {
    initial: i64,
    current: i64,
}

fn low_bits(seed: i64) -> u32 {
    u32::try_from(seed.rem_euclid(1 << 32)).unwrap_or(0)
}

fn mixed(seed: u32) -> u32 {
    let mut value = (seed ^ (seed >> 15)).wrapping_mul(seed | 1);
    value ^= value.wrapping_add((value ^ (value >> 7)).wrapping_mul(value | 0x3d));
    value ^ (value >> 14)
}

impl Dice {
    #[must_use]
    pub const fn new(seed: i64) -> Self {
        Self::resumed(seed, seed)
    }

    #[must_use]
    pub const fn resumed(initial: i64, current: i64) -> Self {
        Self { initial, current }
    }

    #[must_use]
    pub const fn initial(self) -> i64 {
        self.initial
    }

    #[must_use]
    pub const fn current(self) -> i64 {
        self.current
    }

    pub fn reseed(&mut self, seed: i64) {
        self.current = seed;
    }

    pub fn bits(&mut self) -> u32 {
        self.current = self.current.saturating_add(i64::from(STEP));
        mixed(low_bits(self.current))
    }

    pub fn die(&mut self, sides: u16) -> i32 {
        let scaled = u64::from(self.bits()) * u64::from(sides);
        i32::try_from(scaled >> 32).unwrap_or(0).saturating_add(1)
    }
}

#[cfg(test)]
mod tests {
    use super::Dice;
    use alloc::vec::Vec;

    #[test]
    fn rolls_what_the_typescript_engine_rolls() {
        let mut dice = Dice::new(7000);
        let rolls: Vec<i32> = (0..12).map(|_| dice.die(6)).collect();
        assert_eq!(rolls, EXPECTED);
        assert_eq!(dice.current(), 7000 + 12 * 1_831_565_813);
    }

    const EXPECTED: [i32; 12] = [6, 5, 4, 3, 4, 6, 1, 3, 2, 3, 3, 3];
}
