#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub struct PlayerId(u8);

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub struct TeamId(u8);

impl PlayerId {
    pub const NOBODY: Self = Self(u8::MAX);

    #[must_use]
    pub fn at(place: usize) -> Option<Self> {
        u8::try_from(place).ok().map(Self)
    }

    #[must_use]
    pub fn place(self) -> usize {
        usize::from(self.0)
    }
}

impl TeamId {
    pub const FIRST: Self = Self(0);
    pub const SECOND: Self = Self(1);

    #[must_use]
    pub fn at(place: usize) -> Option<Self> {
        u8::try_from(place).ok().map(Self)
    }

    #[must_use]
    pub fn place(self) -> usize {
        usize::from(self.0)
    }
}
