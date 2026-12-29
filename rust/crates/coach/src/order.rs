use core::cmp::Ordering;

use domain::state::player::Player;

fn rank(letter: char) -> (u8, u32) {
    let class = match letter {
        '_' => 0,
        '-' => 1,
        '0'..='9' => 3,
        'a'..='z' => 4,
        _ => 2,
    };
    (class, u32::from(letter))
}

#[must_use]
pub fn locale_compare(a: &str, b: &str) -> Ordering {
    let ranks = |text: &str| text.chars().map(|letter| rank(letter.to_ascii_lowercase()));
    let lower_first = |text: &str| text.chars().map(|letter| letter.is_ascii_uppercase());
    ranks(a).cmp(ranks(b)).then_with(|| lower_first(a).cmp(lower_first(b)))
}

#[must_use]
pub fn by_id(a: &Player, b: &Player) -> Ordering {
    locale_compare(&a.card.key, &b.card.key)
}
