use alloc::{collections::BTreeMap, string::String, vec::Vec};
use core::{
    hash::{Hash, Hasher},
    mem::discriminant,
};

pub type Record = BTreeMap<String, Json>;

#[derive(Clone, Debug, PartialEq)]
pub enum Json {
    Null,
    Flag(bool),
    Whole(i64),
    Real(f64),
    Text(String),
    List(Vec<Json>),
    Record(Record),
}

impl Hash for Json {
    fn hash<H: Hasher>(&self, state: &mut H) {
        discriminant(self).hash(state);
        match self {
            Self::Null => {}
            Self::Flag(flag) => flag.hash(state),
            Self::Whole(value) => value.hash(state),
            Self::Real(value) => value.to_bits().hash(state),
            Self::Text(text) => text.hash(state),
            Self::List(items) => items.hash(state),
            Self::Record(record) => record.hash(state),
        }
    }
}

impl Json {
    #[must_use]
    pub fn get(&self, key: &str) -> Option<&Self> {
        self.record().and_then(|record| record.get(key))
    }

    #[must_use]
    pub const fn record(&self) -> Option<&Record> {
        match self {
            Self::Record(record) => Some(record),
            Self::Null
            | Self::Flag(_)
            | Self::Whole(_)
            | Self::Real(_)
            | Self::Text(_)
            | Self::List(_) => None,
        }
    }

    #[must_use]
    pub const fn text(&self) -> Option<&str> {
        match self {
            Self::Text(text) => Some(text.as_str()),
            Self::Null
            | Self::Flag(_)
            | Self::Whole(_)
            | Self::Real(_)
            | Self::List(_)
            | Self::Record(_) => None,
        }
    }

    #[must_use]
    pub const fn whole(&self) -> Option<i64> {
        match self {
            Self::Whole(value) => Some(*value),
            Self::Null
            | Self::Flag(_)
            | Self::Real(_)
            | Self::Text(_)
            | Self::List(_)
            | Self::Record(_) => None,
        }
    }

    #[must_use]
    pub const fn list(&self) -> Option<&[Self]> {
        match self {
            Self::List(items) => Some(items.as_slice()),
            Self::Null
            | Self::Flag(_)
            | Self::Whole(_)
            | Self::Real(_)
            | Self::Text(_)
            | Self::Record(_) => None,
        }
    }
}
