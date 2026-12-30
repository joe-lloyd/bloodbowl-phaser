use std::collections::BTreeSet;

use domain::json::{Json, Record};

use crate::text::canonical;

const SHOWN: usize = 14;
const SHOWN_LETTERS: usize = 160;

fn short(json: Option<&Json>) -> String {
    json.map_or_else(|| "missing".to_owned(), canonical)
        .chars()
        .take(SHOWN_LETTERS)
        .collect()
}

fn keys<'a>(a: &'a Record, b: &'a Record) -> BTreeSet<&'a String> {
    a.keys().chain(b.keys()).collect()
}

#[derive(Clone, Copy)]
struct Pair<'a> {
    wanted: Option<&'a Json>,
    found: Option<&'a Json>,
}

fn inside<'a>(pair: Pair<'a>) -> Option<Vec<(String, Pair<'a>)>> {
    match (pair.wanted, pair.found) {
        (Some(Json::Record(a)), Some(Json::Record(b))) => {
            let at = |key: &'a String| {
                (
                    format!(".{key}"),
                    Pair {
                        wanted: a.get(key),
                        found: b.get(key),
                    },
                )
            };
            Some(keys(a, b).into_iter().map(at).collect())
        }
        (Some(Json::List(a)), Some(Json::List(b))) => {
            let at = |place: usize| {
                (
                    format!("[{place}]"),
                    Pair {
                        wanted: a.get(place),
                        found: b.get(place),
                    },
                )
            };
            Some((0..a.len().max(b.len())).map(at).collect())
        }
        _ => None,
    }
}

fn collect(path: &str, pair: Pair, out: &mut Vec<String>) {
    if pair.wanted == pair.found || out.len() >= SHOWN {
        return;
    }
    let Some(parts) = inside(pair) else {
        out.push(format!(
            "    {path}: wanted {} found {}",
            short(pair.wanted),
            short(pair.found)
        ));
        return;
    };
    for (name, part) in parts {
        collect(&format!("{path}{name}"), part, out);
    }
}

#[must_use]
pub fn differences(label: &str, wanted: Option<&Json>, found: &Json) -> String {
    if wanted.is_none() {
        return format!("{label} differs, and this recording has no details");
    }
    let mut lines = vec![format!("{label} differs")];
    collect(
        label,
        Pair {
            wanted,
            found: Some(found),
        },
        &mut lines,
    );
    lines.join("\n")
}
