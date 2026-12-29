use alloc::{
    string::{String, ToString as _},
    vec::Vec,
};

use crate::{json::Json, state::player::Player};

fn kind(text: &str) -> String {
    let bare = text.replace(['(', ')'], "").trim().to_lowercase();
    bare.strip_suffix('s').map(Into::into).unwrap_or(bare)
}

fn kinds(parameter: &Json) -> Vec<String> {
    let text = match parameter {
        Json::Text(text) => text.clone(),
        Json::Whole(value) => value.to_string(),
        Json::Null | Json::Flag(_) | Json::Real(_) | Json::List(_) | Json::Record(_) => String::new(),
    };
    text.split(',').map(kind).filter(|kind| !kind.is_empty()).collect()
}

#[must_use]
pub fn matches_keyword(player: &Player, parameter: Option<&Json>) -> bool {
    let wanted = parameter.map(kinds).unwrap_or_default();
    if wanted.iter().any(|kind| kind == "all") {
        return true;
    }
    let mut names = player.card.keywords.iter().map(|word| word.word()).chain([&*player.card.position]).map(kind);
    names.any(|name| wanted.contains(&name))
}
