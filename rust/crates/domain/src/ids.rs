macro_rules! places {
    ($($name:ident),+) => { $(
        #[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
        pub struct $name(u8);

        impl $name {
            #[must_use]
            pub fn at(place: usize) -> Option<Self> {
                u8::try_from(place).ok().map(Self)
            }

            #[must_use]
            pub fn place(self) -> usize {
                usize::from(self.0)
            }
        }
    )+ };
}

places!(PlayerId, TeamId);

impl PlayerId {
    pub const NOBODY: Self = Self(u8::MAX);
}

impl TeamId {
    pub const FIRST: Self = Self(0);
    pub const SECOND: Self = Self(1);
}
