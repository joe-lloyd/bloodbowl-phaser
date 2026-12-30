use alloc::vec::Vec;

use crate::stage::{Point, Rect};

#[derive(Clone, Debug, Default)]
pub struct Grounds {
    pub world: Rect,
    pub corners: [Point; 4],
    pub dugouts: Vec<Vec<Point>>,
    pub sidelines: Vec<Point>,
}
