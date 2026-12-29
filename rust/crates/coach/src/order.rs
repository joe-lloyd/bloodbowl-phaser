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

fn folded(letter: char) -> (u8, u32) {
    rank(letter.to_ascii_lowercase())
}

const fn is_upper(letter: char) -> bool {
    letter.is_ascii_uppercase()
}

#[must_use]
pub fn locale_compare(a: &str, b: &str) -> Ordering {
    let ranks = a.chars().map(folded).cmp(b.chars().map(folded));
    ranks.then_with(|| a.chars().map(is_upper).cmp(b.chars().map(is_upper)))
}

#[must_use]
pub fn by_id(a: &Player, b: &Player) -> Ordering {
    locale_compare(&a.card.key, &b.card.key)
}
