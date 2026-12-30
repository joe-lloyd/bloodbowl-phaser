use domain::json::{Json, Record};
use serde_json::{Number, Value};

fn number(number: &Number) -> Json {
    number
        .as_i64()
        .map(Json::Whole)
        .or_else(|| number.as_f64().map(Json::Real))
        .unwrap_or(Json::Null)
}

fn json(value: Value) -> Json {
    match value {
        Value::Null => Json::Null,
        Value::Bool(flag) => Json::Flag(flag),
        Value::Number(value) => number(&value),
        Value::String(text) => Json::Text(text),
        Value::Array(items) => Json::List(items.into_iter().map(json).collect()),
        Value::Object(fields) => Json::Record(
            fields
                .into_iter()
                .map(|(key, value)| (key, json(value)))
                .collect(),
        ),
    }
}

pub fn parse(text: &str) -> Result<Json, String> {
    serde_json::from_str(text)
        .map(json)
        .map_err(|error| error.to_string())
}

fn index_of(key: &str) -> Option<u32> {
    let index: u32 = key.parse().ok()?;
    (index.to_string() == key && index < u32::MAX).then_some(index)
}

fn write_text(text: &str, out: &mut String) {
    out.push_str(&Value::from(text).to_string());
}

fn write_list(items: &[Json], out: &mut String) {
    out.push('[');
    for (place, item) in items.iter().enumerate() {
        if place > 0 {
            out.push(',');
        }
        write_json(item, out);
    }
    out.push(']');
}

fn write_record(record: &Record, out: &mut String) {
    let mut fields: Vec<(&String, &Json)> = record.iter().collect();
    fields.sort_by_key(|(key, _)| index_of(key).map_or((1, 0), |index| (0, index)));
    out.push('{');
    for (place, (key, value)) in fields.into_iter().enumerate() {
        if place > 0 {
            out.push(',');
        }
        write_text(key, out);
        out.push(':');
        write_json(value, out);
    }
    out.push('}');
}

fn write_json(json: &Json, out: &mut String) {
    match json {
        Json::Null => out.push_str("null"),
        Json::Flag(flag) => out.push_str(if *flag { "true" } else { "false" }),
        Json::Whole(value) => out.push_str(&value.to_string()),
        Json::Real(value) => out.push_str(&value.to_string()),
        Json::Text(text) => write_text(text, out),
        Json::List(items) => write_list(items, out),
        Json::Record(record) => write_record(record, out),
    }
}

#[must_use]
pub fn canonical(json: &Json) -> String {
    let mut out = String::new();
    write_json(json, &mut out);
    out
}

#[must_use]
pub fn fnv1a(text: &str) -> String {
    let hash = text.encode_utf16().fold(0x811c_9dc5_u32, |hash, unit| {
        (hash ^ u32::from(unit)).wrapping_mul(0x0100_0193)
    });
    format!("{hash:08x}")
}

#[cfg(test)]
mod tests {
    use super::{canonical, fnv1a, parse};

    #[test]
    fn writes_what_json_stringify_writes_for_sorted_keys() {
        let cases = [
            (
                r#"{"b":1,"a":[true,null,1.5]}"#,
                r#"{"a":[true,null,1.5],"b":1}"#,
            ),
            (
                r#"{"b":0,"10":1,"9":2,"01":3}"#,
                r#"{"9":2,"10":1,"01":3,"b":0}"#,
            ),
            (
                r#"{"t":"Frönk \"x\"\n\u0001"}"#,
                "{\"t\":\"Frönk \\\"x\\\"\\n\\u0001\"}",
            ),
        ];
        for (text, expected) in cases {
            assert_eq!(
                parse(text).map(|json| canonical(&json)),
                Ok(expected.to_owned())
            );
        }
    }

    #[test]
    fn hashes_utf16_like_the_typescript_engine() {
        assert_eq!(fnv1a("a"), "e40c292c");
        assert_eq!(fnv1a("Frönkelheim"), "1770c99a");
    }
}
