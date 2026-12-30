use alloc::vec::Vec;
use core::ops::Range;

use super::flaw::Flaw;

pub(super) const PAGE_SIDE: usize = 4096;

const TOO_LARGE: Flaw = Flaw("A frame is larger than a page");

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub(super) struct Size {
    pub(super) width: usize,
    pub(super) height: usize,
}

#[derive(Clone, Copy)]
pub(super) struct Sheet {
    pub(super) width: usize,
    pub(super) gap: usize,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub(super) struct Spot {
    pub(super) page: usize,
    pub(super) x: usize,
    pub(super) y: usize,
}

pub(super) struct Shelf {
    pub(super) top: Spot,
    pub(super) height: usize,
    pub(super) pieces: Range<usize>,
}

pub(super) struct Shelves {
    pub(super) spots: Vec<Spot>,
    pub(super) shelves: Vec<Shelf>,
}

impl Shelves {
    pub(super) fn arrange(sizes: &[Size], sheet: Sheet) -> Result<Self, Flaw> {
        let mut spots = Vec::with_capacity(sizes.len());
        let mut shelves: Vec<Shelf> = Vec::new();
        let (mut spot, mut row) = (Spot::default(), 0);
        for (index, size) in sizes.iter().enumerate() {
            if size.width > PAGE_SIDE || size.height > PAGE_SIDE {
                return Err(TOO_LARGE);
            }
            if spot.x + size.width > sheet.width {
                spot = Spot {
                    x: 0,
                    y: spot.y + row + sheet.gap,
                    ..spot
                };
                row = 0;
            }
            if spot.y + size.height > PAGE_SIDE {
                spot = Spot {
                    page: spot.page + 1,
                    ..Spot::default()
                };
                row = 0;
            }
            spots.push(spot);
            row = row.max(size.height);
            match shelves.last_mut().filter(|_| spot.x > 0) {
                Some(shelf) => {
                    shelf.height = row;
                    shelf.pieces.end = index + 1;
                }
                None => shelves.push(Shelf {
                    top: spot,
                    height: row,
                    pieces: index..index + 1,
                }),
            }
            spot.x += size.width + sheet.gap;
        }
        Ok(Self { spots, shelves })
    }

    pub(super) fn heights(&self) -> Vec<usize> {
        let mut heights = Vec::new();
        for shelf in &self.shelves {
            heights.resize(shelf.top.page + 1, 1);
            if let Some(height) = heights.last_mut() {
                *height = shelf.top.y + shelf.height;
            }
        }
        if heights.is_empty() {
            heights.push(1);
        }
        heights
    }
}
