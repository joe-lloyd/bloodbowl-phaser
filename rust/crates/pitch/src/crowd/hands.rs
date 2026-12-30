use crate::stage::Point;

const DRAWN: &str = include_str!("../../../../data/crowd-throwers.txt");

fn row<'a>(who: &str, frame: &str) -> Option<core::str::SplitWhitespace<'a>> {
    DRAWN.lines().find_map(|line| {
        let mut words = line.split_whitespace();
        let is_it = words.next() == Some(who) && words.next() == Some(frame);
        is_it.then_some(words)
    })
}

pub(super) fn hand_of(who: &str, frame: &str) -> Option<Point> {
    let mut place = row(who, frame)?.filter_map(|word| word.parse().ok());
    Some(Point::new(place.next()?, place.next()?))
}

#[cfg(test)]
pub(super) fn is_drawn(who: &str, frame: &str) -> bool {
    row(who, frame).is_some()
}
