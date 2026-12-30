use boundary::{canonical, parse};
use domain::{
    commands::Command,
    json::{Json, Record},
    wire::{Names, Wire as _},
};
use pitch::show::Deed;
use wasm_bindgen::JsValue;

const BEGIN_MATCH: &str = "begin-match";
const TOSS_COIN: &str = "toss-coin";

pub(super) fn failed(reason: impl AsRef<str>) -> JsValue {
    js_sys::Error::new(reason.as_ref()).into()
}

pub(super) fn read(text: &str) -> Result<Json, JsValue> {
    parse(text).map_err(failed)
}

fn plain(word: &str) -> Json {
    Json::Record(Record::from([(
        "type".to_owned(),
        Json::Text(word.to_owned()),
    )]))
}

pub(super) fn deed_text(deed: &Deed, names: &Names) -> String {
    canonical(&match deed {
        Deed::Command(command) => command.to_json(names),
        Deed::BeginMatch => plain(BEGIN_MATCH),
        Deed::TossCoin => plain(TOSS_COIN),
    })
}

pub(super) fn read_deed(text: &str, names: &Names) -> Result<Deed, JsValue> {
    let told = read(text)?;
    match told.get("type").and_then(Json::text) {
        Some(BEGIN_MATCH) => Ok(Deed::BeginMatch),
        Some(TOSS_COIN) => Ok(Deed::TossCoin),
        _ => Command::from_json(&told, names)
            .map(Deed::Command)
            .map_err(failed),
    }
}
