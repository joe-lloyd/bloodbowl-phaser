use alloc::{collections::BTreeMap, string::String, vec::Vec};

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

impl Json {
    #[must_use]
    pub fn get(&self, key: &str) -> Option<&Self> {
        self.record().and_then(|record| record.get(key))
    }

    #[must_use]
    pub const fn record(&self) -> Option<&Record> {
        match self {
            Self::Record(record) => Some(record),
            Self::Null | Self::Flag(_) | Self::Whole(_) | Self::Real(_) | Self::Text(_) | Self::List(_) => None,
        }
    }

    #[must_use]
    pub const fn text(&self) -> Option<&str> {
        match self {
            Self::Text(text) => Some(text.as_str()),
            Self::Null | Self::Flag(_) | Self::Whole(_) | Self::Real(_) | Self::List(_) | Self::Record(_) => None,
        }
    }

    #[must_use]
    pub const fn list(&self) -> Option<&[Self]> {
        match self {
            Self::List(items) => Some(items.as_slice()),
            Self::Null | Self::Flag(_) | Self::Whole(_) | Self::Real(_) | Self::Text(_) | Self::Record(_) => None,
        }
    }
}
