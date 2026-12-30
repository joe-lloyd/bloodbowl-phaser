use super::{
    bits::{Backward, size},
    page::Page,
    states::{Shares, States},
};

const LITERAL_LENGTHS: [(u32, u8); 20] = [
    (16, 1),
    (18, 1),
    (20, 1),
    (22, 1),
    (24, 2),
    (28, 2),
    (32, 3),
    (40, 3),
    (48, 4),
    (64, 6),
    (128, 7),
    (256, 8),
    (512, 9),
    (1024, 10),
    (2048, 11),
    (4096, 12),
    (8192, 13),
    (16384, 14),
    (32768, 15),
    (65536, 16),
];
const MATCH_LENGTHS: [(u32, u8); 21] = [
    (35, 1),
    (37, 1),
    (39, 1),
    (41, 1),
    (43, 2),
    (47, 2),
    (51, 3),
    (59, 3),
    (67, 4),
    (83, 4),
    (99, 5),
    (131, 7),
    (259, 8),
    (515, 9),
    (1027, 10),
    (2051, 11),
    (4099, 12),
    (8195, 13),
    (16387, 14),
    (32771, 15),
    (65539, 16),
];
const LITERAL_SHARES: [i16; 36] = [
    4, 3, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 1, 1, 1, 2, 2, 2, 2, 2, 2, 2, 2, 2, 3, 2, 1, 1, 1, 1, 1,
    -1, -1, -1, -1,
];
const REACH_SHARES: [i16; 29] = [
    1, 1, 1, 1, 1, 1, 2, 2, 2, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, -1, -1, -1, -1, -1,
];
const MATCH_SHARES: [i16; 53] = [
    1, 4, 3, 2, 2, 2, 2, 2, 2, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1,
    1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, -1, -1, -1, -1, -1, -1, -1,
];
const LONGEST_REACH: u8 = 25;

#[derive(Clone, Copy)]
enum Alphabet {
    Literals,
    Reach,
    Match,
}

impl Alphabet {
    fn meaning(self, symbol: u8) -> Option<(u32, u8)> {
        let after = |plain: u8| symbol.checked_sub(plain).map(usize::from);
        match self {
            Self::Literals => after(16).map_or(Some((u32::from(symbol), 0)), |index| {
                LITERAL_LENGTHS.get(index).copied()
            }),
            Self::Match => after(32).map_or(Some((u32::from(symbol) + 3, 0)), |index| {
                MATCH_LENGTHS.get(index).copied()
            }),
            Self::Reach => (symbol <= LONGEST_REACH).then(|| (1 << symbol, symbol)),
        }
    }

    fn known(self) -> Shares {
        match self {
            Self::Literals => Shares::known(6, &LITERAL_SHARES),
            Self::Reach => Shares::known(5, &REACH_SHARES),
            Self::Match => Shares::known(6, &MATCH_SHARES),
        }
    }

    const fn most_log(self) -> u32 {
        match self {
            Self::Literals | Self::Match => 9,
            Self::Reach => 8,
        }
    }

    fn read<'a>(self, mode: u8, data: &'a [u8], kept: &mut Option<States>) -> Option<&'a [u8]> {
        match mode & 3 {
            0 => {
                *kept = Some(self.known().states(|symbol| self.known_meaning(symbol))?);
                Some(data)
            }
            1 => {
                let (symbol, rest) = data.split_first()?;
                *kept = Some(States::always(self.meaning(*symbol)?));
                Some(rest)
            }
            2 => {
                let (shares, rest) = Shares::read(data, self.most_log())?;
                *kept = Some(shares.states(|symbol| self.known_meaning(symbol))?);
                Some(rest)
            }
            _ => kept.is_some().then_some(data),
        }
    }

    fn known_meaning(self, symbol: u8) -> Option<(u32, u8)> {
        match self {
            Self::Reach if symbol > LONGEST_REACH => Some((0, 0)),
            Self::Literals | Self::Match | Self::Reach => self.meaning(symbol),
        }
    }
}

struct Reaches([u32; 3]);

impl Reaches {
    #[inline]
    const fn of(&mut self, value: u32, literals: u32) -> u32 {
        let [first, second, third] = self.0;
        let place = if literals == 0 { value + 1 } else { value };
        let (reach, recent) = match (value > 3, place) {
            (true, _) => (value - 3, [value - 3, first, second]),
            (false, 1) => (first, self.0),
            (false, 2) => (second, [second, first, third]),
            (false, 3) => (third, [third, first, second]),
            (false, _) => (
                first.wrapping_sub(1),
                [first.wrapping_sub(1), first, second],
            ),
        };
        self.0 = recent;
        reach
    }
}

pub(super) struct Sequences {
    literals: Option<States>,
    reach: Option<States>,
    copied: Option<States>,
    reaches: Reaches,
}

fn count_of(data: &[u8]) -> Option<(u32, &[u8])> {
    match data {
        [255, low, high, rest @ ..] => {
            Some((u32::from(u16::from_le_bytes([*low, *high])) + 0x7f00, rest))
        }
        [high @ 128..=254, low, rest @ ..] => {
            Some((u32::from(u16::from_be_bytes([*high - 128, *low])), rest))
        }
        [count @ 0..=127, rest @ ..] => Some((u32::from(*count), rest)),
        _ => None,
    }
}

impl Sequences {
    pub(super) const fn new() -> Self {
        Self {
            literals: None,
            reach: None,
            copied: None,
            reaches: Reaches([1, 4, 8]),
        }
    }

    pub(super) fn play(&mut self, data: &[u8], page: &mut Page) -> Option<()> {
        let (count, rest) = count_of(data)?;
        if count == 0 {
            return rest.is_empty().then_some(());
        }
        let (modes, rest) = rest.split_first()?;
        let rest = Alphabet::Literals.read(modes >> 6, rest, &mut self.literals)?;
        let rest = Alphabet::Reach.read(modes >> 4, rest, &mut self.reach)?;
        let rest = Alphabet::Match.read(modes >> 2, rest, &mut self.copied)?;
        self.run(count, Backward::new(rest)?, page)
    }

    fn run(&mut self, count: u32, mut bits: Backward, page: &mut Page) -> Option<()> {
        let literals = self.literals.as_ref()?;
        let reach = self.reach.as_ref()?;
        let copied = self.copied.as_ref()?;
        let mut literal = literals.first(&mut bits);
        let mut far = reach.first(&mut bits);
        let mut copy = copied.first(&mut bits);
        for left in (0..count).rev() {
            bits.refill();
            let value = far.base.wrapping_add(bits.take(u32::from(far.extra)));
            let length = copy.base.wrapping_add(bits.take(u32::from(copy.extra)));
            let fresh = literal
                .base
                .wrapping_add(bits.take(u32::from(literal.extra)));
            page.literals(size(fresh))?;
            page.copy(size(self.reaches.of(value, fresh)), size(length))?;
            if left > 0 {
                bits.refill();
                literal = literals.after(literal, &mut bits);
                copy = copied.after(copy, &mut bits);
                far = reach.after(far, &mut bits);
            }
        }
        bits.is_read_out().then_some(())
    }
}
