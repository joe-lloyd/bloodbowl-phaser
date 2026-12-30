use alloc::{
    borrow::ToOwned as _,
    boxed::Box,
    format,
    string::{String, ToString as _},
    sync::Arc,
    vec::Vec,
};

use crate::{
    ids::{PlayerId, TeamId},
    json::{Json, Record},
    skill::SkillBook,
    square::Square,
    table::Table,
};

#[derive(Clone, Default)]
pub struct Names {
    pub players: Vec<Arc<str>>,
    pub teams: Vec<Arc<str>>,
    pub book: Arc<SkillBook>,
}

pub type Read<T> = Result<T, String>;

pub fn field<T: Wire>(json: &Json, key: &str, names: &Names) -> Read<T> {
    T::from_json(json.get(key).unwrap_or(&Json::Null), names)
        .map_err(|problem| format!("{key}: {problem}"))
}

pub trait Wire: Sized {
    fn to_json(&self, names: &Names) -> Json;

    fn from_json(json: &Json, names: &Names) -> Read<Self>;
}

pub trait Key: Copy + PartialEq {
    fn name(self, names: &Names) -> &str;

    fn find(name: &str, names: &Names) -> Option<Self>;
}

macro_rules! named_places {
    ($($key:ident in $list:ident),+) => { $(
        impl Key for $key {
            fn name(self, names: &Names) -> &str {
                names.$list.get(self.place()).map_or("", AsRef::as_ref)
            }

            fn find(name: &str, names: &Names) -> Option<Self> {
                let place = names.$list.iter().position(|known| **known == *name);
                place.and_then(Self::at)
            }
        }
    )+ };
}

named_places!(PlayerId in players, TeamId in teams);

fn wrong<T>(json: &Json, wanted: &str) -> Read<T> {
    Err(format!("expected {wanted}, found {json:?}"))
}

fn key_from<K: Key>(json: &Json, names: &Names) -> Read<K> {
    match json.text().and_then(|name| K::find(name, names)) {
        Some(key) => Ok(key),
        None => wrong(json, "a known player or team"),
    }
}

macro_rules! wire_keys {
    ($($key:ty),+) => { $(
        impl Wire for $key {
            fn to_json(&self, names: &Names) -> Json {
                Json::Text(self.name(names).to_owned())
            }

            fn from_json(json: &Json, names: &Names) -> Read<Self> {
                key_from(json, names)
            }
        }
    )+ };
}

wire_keys!(PlayerId, TeamId);

macro_rules! wire_whole {
    ($($whole:ty),+) => { $(
        impl Wire for $whole {
            fn to_json(&self, _names: &Names) -> Json {
                Json::Whole(i64::from(*self))
            }

            fn from_json(json: &Json, _names: &Names) -> Read<Self> {
                let Some(value) = json.whole() else {
                    return wrong(json, "a whole number");
                };
                Self::try_from(value).map_err(|error| error.to_string())
            }
        }
    )+ };
}

wire_whole!(i8, i32, u8, u32);

impl Wire for i64 {
    fn to_json(&self, _names: &Names) -> Json {
        Json::Whole(*self)
    }

    fn from_json(json: &Json, _names: &Names) -> Read<Self> {
        json.whole()
            .map_or_else(|| wrong(json, "a whole number"), Ok)
    }
}

impl Wire for bool {
    fn to_json(&self, _names: &Names) -> Json {
        Json::Flag(*self)
    }

    fn from_json(json: &Json, _names: &Names) -> Read<Self> {
        match json {
            Json::Flag(flag) => Ok(*flag),
            Json::Null
            | Json::Whole(_)
            | Json::Real(_)
            | Json::Text(_)
            | Json::List(_)
            | Json::Record(_) => wrong(json, "true or false"),
        }
    }
}

impl Wire for String {
    fn to_json(&self, _names: &Names) -> Json {
        Json::Text(self.clone())
    }

    fn from_json(json: &Json, _names: &Names) -> Read<Self> {
        json.text()
            .map_or_else(|| wrong(json, "text"), |text| Ok(text.to_owned()))
    }
}

impl Wire for Arc<str> {
    fn to_json(&self, _names: &Names) -> Json {
        Json::Text((**self).to_owned())
    }

    fn from_json(json: &Json, _names: &Names) -> Read<Self> {
        json.text()
            .map_or_else(|| wrong(json, "text"), |text| Ok(Self::from(text)))
    }
}

impl Wire for Json {
    fn to_json(&self, _names: &Names) -> Json {
        self.clone()
    }

    fn from_json(json: &Json, _names: &Names) -> Read<Self> {
        Ok(json.clone())
    }
}

impl<T: Wire> Wire for Box<T> {
    fn to_json(&self, names: &Names) -> Json {
        (**self).to_json(names)
    }

    fn from_json(json: &Json, names: &Names) -> Read<Self> {
        T::from_json(json, names).map(Self::new)
    }
}

impl<T: Wire> Wire for Vec<T> {
    fn to_json(&self, names: &Names) -> Json {
        Json::List(self.iter().map(|item| item.to_json(names)).collect())
    }

    fn from_json(json: &Json, names: &Names) -> Read<Self> {
        json.list().map_or_else(
            || wrong(json, "a list"),
            |items| items.iter().map(|item| T::from_json(item, names)).collect(),
        )
    }
}

impl<T: Wire> Wire for Option<T> {
    fn to_json(&self, names: &Names) -> Json {
        self.as_ref()
            .map_or(Json::Null, |value| value.to_json(names))
    }

    fn from_json(json: &Json, names: &Names) -> Read<Self> {
        if *json == Json::Null {
            return Ok(None);
        }
        T::from_json(json, names).map(Some)
    }
}

impl<K: Key, V: Wire> Wire for Table<K, V> {
    fn to_json(&self, names: &Names) -> Json {
        Json::Record(
            self.iter()
                .map(|(key, value)| (key.name(names).to_owned(), value.to_json(names)))
                .collect(),
        )
    }

    fn from_json(json: &Json, names: &Names) -> Read<Self> {
        let Some(record) = json.record() else {
            return wrong(json, "a record");
        };
        record
            .iter()
            .map(|(name, value)| {
                Ok((
                    key_from(&Json::Text(name.clone()), names)?,
                    V::from_json(value, names)?,
                ))
            })
            .collect()
    }
}

impl Wire for Square {
    fn to_json(&self, names: &Names) -> Json {
        let axes = [("x", self.x), ("y", self.y)];
        Json::Record(
            axes.into_iter()
                .map(|(name, value)| (name.to_owned(), value.to_json(names)))
                .collect(),
        )
    }

    fn from_json(json: &Json, names: &Names) -> Read<Self> {
        let axis = |name| i8::from_json(json.get(name).unwrap_or(&Json::Null), names);
        Ok(Self {
            x: axis("x")?,
            y: axis("y")?,
        })
    }
}

#[derive(Clone, Copy)]
pub struct Field<'a> {
    pub key: &'static str,
    pub names: &'a Names,
}

impl Field<'_> {
    fn found<'json>(&self, record: &'json Record) -> Option<&'json Json> {
        record.get(self.key)
    }

    fn told<T>(&self, read: Read<T>) -> Read<T> {
        read.map_err(|problem| format!("{}: {problem}", self.key))
    }
}

pub mod always {
    use super::{Field, Json, Read, Record, Wire};

    pub fn put<T: Wire>(record: &mut Record, value: &T, field: Field) {
        record.insert(field.key.into(), value.to_json(field.names));
    }

    pub fn take<T: Wire>(record: &Record, field: Field) -> Read<T> {
        field.told(T::from_json(
            field.found(record).unwrap_or(&Json::Null),
            field.names,
        ))
    }
}

pub mod maybe {
    use super::{Field, Read, Record, Wire};

    pub fn put<T: Wire>(record: &mut Record, value: &Option<T>, field: Field) {
        if let Some(value) = value {
            record.insert(field.key.into(), value.to_json(field.names));
        }
    }

    pub fn take<T: Wire>(record: &Record, field: Field) -> Read<Option<T>> {
        field.found(record).map_or(Ok(None), |json| {
            field.told(Option::from_json(json, field.names))
        })
    }
}

pub mod flag {
    use super::{Field, Json, Read, Record};

    pub fn put(record: &mut Record, value: &bool, field: Field) {
        if *value {
            record.insert(field.key.into(), Json::Flag(true));
        }
    }

    pub fn take(record: &Record, field: Field) -> Read<bool> {
        Ok(field.found(record) == Some(&Json::Flag(true)))
    }
}

pub mod filled {
    use super::{Field, Read, Record, Wire};

    pub use super::always::put;

    pub fn take<T: Wire + Default>(record: &Record, field: Field) -> Read<T> {
        field.found(record).map_or_else(
            || Ok(T::default()),
            |json| field.told(T::from_json(json, field.names)),
        )
    }
}

pub mod blank {
    use super::{Field, Json, Read, Record, String, Wire};

    pub fn put<T: Wire>(record: &mut Record, value: &Option<T>, field: Field) {
        let json = value.as_ref().map_or_else(
            || Json::Text(String::new()),
            |value| value.to_json(field.names),
        );
        record.insert(field.key.into(), json);
    }

    pub fn take<T: Wire>(record: &Record, field: Field) -> Read<Option<T>> {
        match field.found(record).filter(|json| json.text() != Some("")) {
            Some(json) => field.told(Option::from_json(json, field.names)),
            None => Ok(None),
        }
    }
}

macro_rules! by_mode {
    ($call:ident $input:tt) => { $crate::wire::always::$call $input };
    ($call:ident blank $input:tt) => { $crate::wire::blank::$call $input };
    ($call:ident maybe $input:tt) => { $crate::wire::maybe::$call $input };
    ($call:ident flag $input:tt) => { $crate::wire::flag::$call $input };
    ($call:ident filled $input:tt) => { $crate::wire::filled::$call $input };
}

macro_rules! record {
    ($(#[$meta:meta])* $name:ident {}) => {
        $(#[$meta])*
        #[derive(Clone, Debug, PartialEq)]
        pub struct $name {}

        impl $crate::wire::Wire for $name {
            fn to_json(&self, _names: &$crate::wire::Names) -> $crate::json::Json {
                $crate::json::Json::Record($crate::json::Record::new())
            }

            fn from_json(_json: &$crate::json::Json, _names: &$crate::wire::Names) -> $crate::wire::Read<Self> {
                Ok(Self {})
            }
        }
    };
    ($(#[$meta:meta])* $name:ident { $($field:ident : $type:ty = $key:literal $(as $mode:ident)?),* $(,)? }) => {
        $(#[$meta])*
        #[derive(Clone, Debug, PartialEq)]
        pub struct $name { $(pub $field: $type),+ }

        impl $crate::wire::Wire for $name {
            fn to_json(&self, names: &$crate::wire::Names) -> $crate::json::Json {
                let mut record = $crate::json::Record::new();
                $($crate::wire::by_mode!(put $($mode)? (&mut record, &self.$field, $crate::wire::Field { key: $key, names }));)+
                $crate::json::Json::Record(record)
            }

            fn from_json(json: &$crate::json::Json, names: &$crate::wire::Names) -> $crate::wire::Read<Self> {
                let empty = $crate::json::Record::new();
                let record = json.record().unwrap_or(&empty);
                Ok(Self { $($field: $crate::wire::by_mode!(take $($mode)? (record, $crate::wire::Field { key: $key, names }))?),+ })
            }
        }
    };
}

macro_rules! tagged {
    ($(#[$meta:meta])* $name:ident by $tag:literal { $($variant:ident($payload:ty) = $word:literal),+ $(,)? }) => {
        $(#[$meta])*
        #[derive(Clone, Debug, PartialEq)]
        pub enum $name { $($variant($payload)),+ }

        impl $name {
            pub const WORDS: &'static [&'static str] = &[$($word),+];

            #[must_use]
            pub const fn word(&self) -> &'static str {
                match self { $(Self::$variant(_) => $word),+ }
            }
        }

        impl $crate::wire::Wire for $name {
            fn to_json(&self, names: &$crate::wire::Names) -> $crate::json::Json {
                let inner = match self { $(Self::$variant(payload) => $crate::wire::Wire::to_json(payload, names)),+ };
                let mut record = inner.record().cloned().unwrap_or_default();
                record.insert($tag.into(), $crate::json::Json::Text(self.word().into()));
                $crate::json::Json::Record(record)
            }

            fn from_json(json: &$crate::json::Json, names: &$crate::wire::Names) -> $crate::wire::Read<Self> {
                match json.get($tag).and_then($crate::json::Json::text) {
                    $(Some($word) => <$payload as $crate::wire::Wire>::from_json(json, names).map(Self::$variant),)+
                    other => Err(alloc::format!("unknown {} {other:?}", $tag)),
                }
            }
        }
    };
}

macro_rules! wire_words {
    ($($name:ty),+ $(,)?) => { $(
        impl $crate::wire::Wire for $name {
            fn to_json(&self, _names: &$crate::wire::Names) -> $crate::json::Json {
                $crate::json::Json::Text(self.word().into())
            }

            fn from_json(json: &$crate::json::Json, _names: &$crate::wire::Names) -> $crate::wire::Read<Self> {
                json.text().and_then(Self::from_word).ok_or_else(|| alloc::format!("unknown word {json:?}"))
            }
        }
    )+ };
}

pub(crate) use {by_mode, record, tagged, wire_words};
