use super::{
    ink::Ink,
    shelves::{Size, Spot},
};

pub struct Piece<'a> {
    pub name: &'a str,
    pub(super) spot: Spot,
    pub(super) size: Size,
    pub(super) left: i32,
    pub(super) top: i32,
}

pub(super) struct Strip<'a> {
    pub(super) inks: &'a mut [Ink],
    pub(super) stride: usize,
    pub(super) left: usize,
}

impl Strip<'_> {
    #[inline]
    pub(super) fn row(&mut self, row: usize, width: usize) -> Option<&mut [Ink]> {
        let start = row * self.stride + self.left;
        self.inks.get_mut(start..start + width)
    }
}

impl Piece<'_> {
    #[must_use]
    pub fn numbers(&self) -> [i32; 7] {
        let Self {
            spot,
            size,
            left,
            top,
            ..
        } = self;
        let [page, x, y, width, height] = [spot.page, spot.x, spot.y, size.width, size.height]
            .map(|number| i32::try_from(number).unwrap_or(i32::MAX));
        [page, x, y, width, height, *left, *top]
    }
}
