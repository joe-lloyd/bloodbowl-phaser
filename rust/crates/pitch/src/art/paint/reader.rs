use alloc::vec::Vec;

const TENS: [f64; 16] = [
    1e0, 1e1, 1e2, 1e3, 1e4, 1e5, 1e6, 1e7, 1e8, 1e9, 1e10, 1e11, 1e12, 1e13, 1e14, 1e15,
];

pub(super) struct Reader<'a>(&'a [u8]);

impl<'a> Reader<'a> {
    pub(super) const fn new(text: &'a [u8]) -> Self {
        Self(text)
    }

    fn has(&mut self, wanted: u8) -> bool {
        self.0 = self.0.trim_ascii_start();
        let rest = self.0.strip_prefix(&[wanted]);
        self.0 = rest.unwrap_or(self.0);
        rest.is_some()
    }

    fn need(&mut self, wanted: u8) -> Option<()> {
        self.has(wanted).then_some(())
    }

    fn cut(&mut self, length: usize) -> Option<&'a [u8]> {
        let (part, rest) = self.0.split_at_checked(length)?;
        self.0 = rest;
        Some(part)
    }

    fn while_in(&mut self, is_part: impl Fn(u8) -> bool) -> Option<&'a [u8]> {
        self.0 = self.0.trim_ascii_start();
        let length = self.0.iter().take_while(|byte| is_part(**byte)).count();
        self.cut(length)
    }

    pub(super) fn text(&mut self) -> Option<&'a str> {
        self.need(b'"')?;
        let length = self
            .0
            .iter()
            .position(|byte| matches!(byte, b'"' | b'\\'))?;
        let text = str::from_utf8(self.cut(length)?).ok()?;
        self.0 = self.0.strip_prefix(b"\"")?;
        Some(text)
    }

    pub(super) fn number<T: TryFrom<u32>>(&mut self) -> Option<T> {
        let digits = self.while_in(|byte| byte.is_ascii_digit())?;
        let number: u32 = str::from_utf8(digits).ok()?.parse().ok()?;
        T::try_from(number).ok()
    }

    pub(super) fn numbers<T: TryFrom<u32>>(&mut self) -> Option<Vec<T>> {
        self.list(Self::number)
    }

    pub(super) fn flag(&mut self) -> Option<bool> {
        match self.while_in(|byte| byte.is_ascii_lowercase())? {
            b"true" => Some(true),
            b"false" => Some(false),
            _ => None,
        }
    }

    pub(super) fn real(&mut self) -> Option<f64> {
        let text = self.while_in(|byte| byte.is_ascii_digit() || byte == b'.')?;
        let digits = text.iter().filter(|byte| **byte != b'.');
        let (count, value) = digits.fold((0, 0.0), |(count, value), digit| {
            (count + 1, value * 10.0 + f64::from(digit - b'0'))
        });
        let places = text.iter().rev().position(|byte| *byte == b'.');
        let scale = TENS.get(places.unwrap_or(0))?;
        (0 < count && count < TENS.len()).then_some(value / scale)
    }

    pub(super) fn list<T>(&mut self, item: impl Fn(&mut Self) -> Option<T>) -> Option<Vec<T>> {
        let mut items = Vec::new();
        self.need(b'[')?;
        while !self.has(b']') {
            items.push(item(self)?);
            let is_more = self.has(b',');
            if !is_more && self.0.first() != Some(&b']') {
                return None;
            }
        }
        Some(items)
    }

    pub(super) fn record(
        &mut self,
        mut entry: impl FnMut(&mut Self, &'a str) -> Option<()>,
    ) -> Option<()> {
        self.need(b'{')?;
        while !self.has(b'}') {
            let key = self.text()?;
            self.need(b':')?;
            entry(self, key)?;
            let is_more = self.has(b',');
            if !is_more && self.0.first() != Some(&b'}') {
                return None;
            }
        }
        Some(())
    }

    pub(super) fn is_done(&self) -> bool {
        self.0.trim_ascii().is_empty()
    }
}
