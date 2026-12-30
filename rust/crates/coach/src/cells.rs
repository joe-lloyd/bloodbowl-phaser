use domain::square::Square;

const CELLS: usize = 1024;
const LAST: u16 = 1023;
const LINES: usize = 32;
const NEAR: u32 = 0b111;
const NEAR_BESIDE: u32 = 0b101;
const NEAR_STEPS: [i16; 16] = [-33, -32, -31, -1, 0, 1, 31, 32, 33, 0, 0, 0, 0, 0, 0, 0];

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub struct Key(u16);

fn padded(value: i8) -> u16 {
    u16::from(value.wrapping_add(1).cast_unsigned()) & 31
}

#[must_use]
pub fn key(at: Square) -> Key {
    Key((padded(at.y) << 5) | padded(at.x))
}

fn axis(value: u16) -> i8 {
    i8::try_from(value).unwrap_or(0).wrapping_sub(1)
}

fn low(value: u32) -> usize {
    usize::try_from(value).unwrap_or(0)
}

impl Key {
    #[must_use]
    pub fn square(self) -> Square {
        Square {
            x: axis(self.0 & 31),
            y: axis(self.0 >> 5),
        }
    }

    #[must_use]
    pub const fn plus(self, step: i16) -> Self {
        Self(self.0.wrapping_add_signed(step) & LAST)
    }

    #[must_use]
    pub const fn bits(self) -> u16 {
        self.0
    }

    #[must_use]
    pub const fn from_bits(bits: u16) -> Self {
        Self(bits & LAST)
    }

    #[must_use]
    pub const fn is_beside(self, other: Self) -> bool {
        matches!(self.0.abs_diff(other.0), 1 | 31 | 32 | 33)
    }

    const fn column(self) -> u16 {
        self.0 & 31
    }

    fn line(self) -> usize {
        usize::from(self.0 >> 5)
    }

    fn place(self) -> usize {
        usize::from(self.0 & LAST)
    }

    #[must_use]
    pub fn on_line(line: usize, column: u32) -> Self {
        let line = u16::try_from(line).unwrap_or(0);
        let column = u16::try_from(column).unwrap_or(0);
        Self(((line << 5) | column) & LAST)
    }
}

#[derive(Clone)]
pub struct Cells<T>([T; CELLS]);

impl<T: Copy + Default> Default for Cells<T> {
    fn default() -> Self {
        Self([T::default(); CELLS])
    }
}

impl<T: Copy + Default> Cells<T> {
    #[must_use]
    pub fn at(&self, key: Key) -> T {
        self.0.get(key.place()).copied().unwrap_or_default()
    }

    pub fn put(&mut self, key: Key, value: T) {
        if let Some(cell) = self.0.get_mut(key.place()) {
            *cell = value;
        }
    }

    pub fn take(&mut self, key: Key) -> T {
        self.0.get_mut(key.place()).map_or_default(core::mem::take)
    }
}

impl Cells<u8> {
    pub fn count(&mut self, key: Key) {
        self.put(key, self.at(key).wrapping_add(1));
    }

    #[must_use]
    pub fn signed(&self) -> Cells<i8> {
        Cells(self.0.map(u8::cast_signed))
    }
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Rows([u32; LINES]);

pub struct Near {
    from: Key,
    left: u32,
}

impl Near {
    #[must_use]
    pub const fn is_empty(&self) -> bool {
        self.left == 0
    }
}

impl Iterator for Near {
    type Item = Key;

    fn next(&mut self) -> Option<Key> {
        if self.left == 0 {
            return None;
        }
        let place = low(self.left.trailing_zeros()) & 15;
        self.left &= self.left.wrapping_sub(1);
        NEAR_STEPS.get(place).map(|&step| self.from.plus(step))
    }
}

fn bit(key: Key) -> u32 {
    1_u32.wrapping_shl(u32::from(key.column()))
}

fn beside(line: u32, key: Key) -> u32 {
    line.wrapping_shr(u32::from(key.column()).wrapping_sub(1)) & NEAR
}

impl Rows {
    #[must_use]
    pub fn line(&self, line: usize) -> u32 {
        self.0.get(line & 31).copied().unwrap_or(0)
    }

    pub fn put_line(&mut self, line: usize, held: u32) {
        if let Some(old) = self.0.get_mut(line & 31) {
            *old = held;
        }
    }

    #[must_use]
    pub fn has(&self, key: Key) -> bool {
        self.line(key.line()) & bit(key) != 0
    }

    pub fn insert(&mut self, key: Key) {
        self.put_line(key.line(), self.line(key.line()) | bit(key));
    }

    pub fn remove(&mut self, key: Key) {
        self.put_line(key.line(), self.line(key.line()) & !bit(key));
    }

    #[must_use]
    pub fn near(&self, key: Key) -> Near {
        let line = key.line();
        let above = beside(self.line(line.wrapping_sub(1)), key);
        let own = beside(self.line(line), key) & NEAR_BESIDE;
        let below = beside(self.line(line.wrapping_add(1)), key);
        Near {
            from: key,
            left: above | (own << 3) | (below << 6),
        }
    }

    #[must_use]
    pub fn spread(&self) -> Self {
        let mut wide = Self::default();
        let above = core::iter::once(0).chain(self.0);
        let below = self.0.into_iter().skip(1).chain([0]);
        for (((wide, own), above), below) in wide.0.iter_mut().zip(self.0).zip(above).zip(below) {
            let around = own | above | below;
            *wide = around.wrapping_shl(1) | around.wrapping_shr(1) | above | below;
        }
        wide
    }

    #[must_use]
    pub fn and(mut self, other: &Self) -> Self {
        for (own, other) in self.0.iter_mut().zip(other.0) {
            *own &= other;
        }
        self
    }

    #[must_use]
    pub fn or(mut self, other: &Self) -> Self {
        for (own, other) in self.0.iter_mut().zip(other.0) {
            *own |= other;
        }
        self
    }

    #[must_use]
    pub fn without(mut self, other: &Self) -> Self {
        for (own, other) in self.0.iter_mut().zip(other.0) {
            *own &= !other;
        }
        self
    }

    pub fn insert_near(&mut self, key: Key) {
        let line = key.line();
        let left = u32::from(key.column()).wrapping_sub(1);
        for (line, near) in [
            (line.wrapping_sub(1), NEAR),
            (line, NEAR_BESIDE),
            (line.wrapping_add(1), NEAR),
        ] {
            self.put_line(line, self.line(line) | near.wrapping_shl(left));
        }
    }

    #[must_use]
    pub fn is_empty(&self) -> bool {
        self.0.iter().all(|line| *line == 0)
    }

    #[must_use]
    pub fn size(&self) -> usize {
        low(self.0.iter().map(|line| line.count_ones()).sum())
    }

    #[must_use]
    pub fn rank(&self, key: Key) -> usize {
        let before: u32 = self
            .0
            .iter()
            .take(key.line())
            .map(|line| line.count_ones())
            .sum();
        let own = self.line(key.line()) & bit(key).wrapping_sub(1);
        low(before.wrapping_add(own.count_ones()))
    }

    pub fn iter(&self) -> impl Iterator<Item = Key> {
        (0..LINES)
            .flat_map(|line| Line(self.line(line)).map(move |column| Key::on_line(line, column)))
    }
}

pub struct Line(pub u32);

impl Iterator for Line {
    type Item = u32;

    fn next(&mut self) -> Option<u32> {
        if self.0 == 0 {
            return None;
        }
        let column = self.0.trailing_zeros();
        self.0 &= self.0.wrapping_sub(1);
        Some(column)
    }
}
