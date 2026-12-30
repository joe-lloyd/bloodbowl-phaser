use alloc::format;

use crate::{json::Json, skill::Skill, state::player::Player};

fn leading_number(text: &str) -> Option<i32> {
    let text = text.trim_start();
    let is_negative = text.starts_with('-');
    let digits = text.strip_prefix(['-', '+']).unwrap_or(text);
    let number = digits
        .split(|letter: char| !letter.is_ascii_digit())
        .next()?
        .parse::<i32>()
        .ok()?;
    Some(if is_negative {
        number.saturating_neg()
    } else {
        number
    })
}

fn number_in(parameter: &Json) -> Option<i32> {
    match parameter {
        Json::Text(text) => leading_number(text),
        Json::Whole(value) => i32::try_from(*value).ok(),
        Json::Real(value) => leading_number(&format!("{value}")),
        Json::Null | Json::Flag(_) | Json::List(_) | Json::Record(_) => None,
    }
}

#[must_use]
pub fn number_of(player: &Player, skill: Skill, otherwise: i32) -> i32 {
    player
        .skills
        .parameter(skill)
        .and_then(number_in)
        .filter(|number| *number != 0)
        .unwrap_or(otherwise)
}
