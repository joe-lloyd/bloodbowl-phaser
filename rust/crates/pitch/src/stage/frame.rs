use alloc::vec::Vec;

use super::{geometry::Rect, textures::PageId};

pub const FLOATS_PER_VERTEX: usize = 9;

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct DrawCall {
    pub page: Option<PageId>,
    pub clip: Rect,
    pub first: usize,
    pub count: usize,
}

#[derive(Clone, Debug, Default, PartialEq)]
pub struct Frame {
    pub background: [f32; 4],
    pub vertices: Vec<f32>,
    pub calls: Vec<DrawCall>,
}

impl Frame {
    pub(super) fn clear(&mut self) {
        self.vertices.clear();
        self.calls.clear();
    }
}
