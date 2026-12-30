use alloc::{borrow::ToOwned as _, format, string::String, vec::Vec};

use domain::{
    json::{Json, Record},
    state::words::MatchType,
};

use crate::weights::{DEFAULT_WEIGHTS, Override, Weights};

#[derive(Clone, Debug, PartialEq)]
pub struct WeightFile {
    pub weights: Weights,
    pub rosters: Option<Vec<(String, Vec<Override>)>>,
    pub game_types: Option<Vec<(MatchType, Vec<Override>)>>,
}

fn object<'a>(raw: &'a Json, place: &str) -> Result<&'a Record, String> {
    raw.record()
        .ok_or_else(|| format!("{place} must be a JSON object"))
}

fn number(value: &Json) -> Option<f64> {
    match value {
        Json::Whole(value) => i32::try_from(*value).ok().map(f64::from),
        Json::Real(value) => Some(*value).filter(|value| value.is_finite()),
        Json::Null | Json::Flag(_) | Json::Text(_) | Json::List(_) | Json::Record(_) => None,
    }
}

fn override_of((name, value): (&String, &Json)) -> Result<Override, String> {
    let known = Weights::known_name(name).ok_or_else(|| format!("unknown weight \"{name}\""))?;
    let value =
        number(value).ok_or_else(|| format!("weight \"{name}\" must be a finite number"))?;
    Ok((known, value))
}

fn overrides(raw: &Json, place: &str) -> Result<Vec<Override>, String> {
    object(raw, place)?.iter().map(override_of).collect()
}

fn roster_overrides(raw: &Json, rosters: &Record) -> Result<Vec<(String, Vec<Override>)>, String> {
    let read = |(name, value): (&String, &Json)| {
        if !rosters.contains_key(name) {
            return Err(format!("unknown roster \"{name}\""));
        }
        Ok((name.to_owned(), overrides(value, name)?))
    };
    object(raw, "rosters")?.iter().map(read).collect()
}

fn game_type_overrides(raw: &Json) -> Result<Vec<(MatchType, Vec<Override>)>, String> {
    let read = |(name, value): (&String, &Json)| {
        let known = MatchType::from_word(name).filter(|known| *known != MatchType::Deathbowl);
        let game_type = known.ok_or_else(|| format!("unknown game type \"{name}\""))?;
        Ok((game_type, overrides(value, name)?))
    };
    object(raw, "gameTypes")?.iter().map(read).collect()
}

pub fn parse_weight_file(raw: &Json, rosters: &Record) -> Result<WeightFile, String> {
    let file = object(raw, "weights")?;
    let own = file
        .iter()
        .filter(|(name, _)| *name != "rosters" && *name != "gameTypes");
    let own: Vec<Override> = own.map(override_of).collect::<Result<_, _>>()?;
    Ok(WeightFile {
        weights: DEFAULT_WEIGHTS.with(&own),
        rosters: file
            .get("rosters")
            .map(|raw| roster_overrides(raw, rosters))
            .transpose()?,
        game_types: file.get("gameTypes").map(game_type_overrides).transpose()?,
    })
}

const BOUNDS: &[(&str, f64, f64)] = &[
    ("safeScore", 0.2, 0.99),
    ("safeMove", 0.2, 0.99),
    ("sureBlock", 0.2, 0.99),
    ("pickupMin", 0.2, 0.99),
    ("kickDepth", 2.0, 6.0),
    ("kickWide", 0.0, 1.0),
    ("lossClock", 0.0, 1.0),
    ("spareLoss", 0.0, 0.5),
    ("hitClock", 0.0, 1.0),
    ("targetStrength", 0.0, 4.0),
    ("turnoverRerolls", 0.0, 24.0),
    ("turnoverCarrier", 0.0, 24.0),
    ("turnoverMarker", 0.0, 48.0),
    ("turnoverBehind", 0.0, 24.0),
    ("keptBack", 0.0, 12.0),
    ("stopScore", 0.0, 2.0),
    ("touchdown", 100.0, 100.0),
];

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Bounds {
    pub least: f64,
    pub most: f64,
}

#[must_use]
pub fn weight_bounds(name: &str) -> Option<Bounds> {
    let fixed = BOUNDS.iter().find(|(bounded, ..)| *bounded == name);
    if let Some(&(_, least, most)) = fixed {
        return Some(Bounds { least, most });
    }
    let value = DEFAULT_WEIGHTS.weight(name)?;
    Some(Bounds {
        least: value / 4.0,
        most: value * 4.0,
    })
}
