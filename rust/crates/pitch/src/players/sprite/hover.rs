use crate::stage::Point;

#[derive(Clone, Copy, Debug, PartialEq)]
pub(super) enum Entry {
    Tumbled,
    Looped,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub(super) struct Hover {
    pub at: Point,
    pub to: Point,
    pub lift: f64,
    pub sink: f64,
    pub entry: Entry,
}
