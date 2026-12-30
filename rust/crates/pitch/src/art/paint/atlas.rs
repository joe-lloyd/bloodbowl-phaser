use alloc::{boxed::Box, vec::Vec};

use super::{
    classic::{Classic, ClassicLook},
    flaw::Flaw,
    ink::Ink,
    piece::{Piece, Strip},
    shelves::{PAGE_SIDE, Sheet, Shelves, Spot},
    smooth::{Smooth, SmoothLook},
};

enum Brush<'a> {
    Smooth(Box<Smooth<'a>>),
    Classic(Box<Classic<'a>>),
}

pub struct Atlas<'a> {
    pub width: usize,
    pub heights: Vec<usize>,
    pub pieces: Vec<Piece<'a>>,
    shelves: Shelves,
    brush: Brush<'a>,
}

impl<'a> Atlas<'a> {
    pub fn smooth(look: &SmoothLook<'a>) -> Result<Self, Flaw> {
        let smooth = Smooth::new(look)?;
        let width = smooth.page_width();
        let shelves = Shelves::arrange(&smooth.sizes(), Sheet { width, gap: 0 })?;
        let pieces = pieces(&shelves, |index, spot| smooth.piece(index, spot));
        Ok(Self {
            width,
            heights: shelves.heights(),
            pieces,
            shelves,
            brush: Brush::Smooth(Box::new(smooth)),
        })
    }

    pub(super) fn classic(look: &ClassicLook<'a>) -> Result<Self, Flaw> {
        let classic = Classic::new(look);
        let width = PAGE_SIDE;
        let shelves = Shelves::arrange(&classic.sizes(), Sheet { width, gap: 1 })?;
        let pieces = pieces(&shelves, |index, spot| classic.piece(index, spot));
        Ok(Self {
            width,
            heights: shelves.heights(),
            pieces,
            shelves,
            brush: Brush::Classic(Box::new(classic)),
        })
    }

    pub fn paint(&mut self, page: usize, mut give: impl FnMut(usize, &[u8])) {
        let stride = self.width;
        let mut inks: Vec<Ink> = Vec::new();
        let shelves = self.shelves.shelves.iter();
        for shelf in shelves.filter(|shelf| shelf.top.page == page) {
            inks.clear();
            inks.resize(stride * shelf.height, Ink::default());
            for index in shelf.pieces.clone() {
                let left = self.shelves.spots.get(index).map_or(0, |spot| spot.x);
                let mut strip = Strip {
                    inks: &mut inks,
                    stride,
                    left,
                };
                match &mut self.brush {
                    Brush::Smooth(smooth) => smooth.draw(index, &mut strip),
                    Brush::Classic(classic) => classic.draw(index, &mut strip),
                }
            }
            give(shelf.top.y, inks.as_flattened());
        }
    }
}

fn pieces<'a>(
    shelves: &Shelves,
    piece: impl Fn(usize, Spot) -> Option<Piece<'a>>,
) -> Vec<Piece<'a>> {
    let spots = shelves.spots.iter().enumerate();
    spots
        .filter_map(|(index, spot)| piece(index, *spot))
        .collect()
}
