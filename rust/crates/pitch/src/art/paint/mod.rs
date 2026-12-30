mod classic;
mod finish;
mod ink;
mod job;
mod lanes;
mod layer;
mod reader;
mod shelves;
mod smooth;
mod squeeze;
mod unpack;

use alloc::{boxed::Box, string::String, vec::Vec};

pub use classic::ClassicPalette;
pub use ink::Colours;
pub use job::Job;
pub use layer::{Depth, Layer};
pub use smooth::{Edges, Scale};

use classic::Classic;
use ink::Ink;
use shelves::{Sheet, Shelves, Size, Spot};
use smooth::{Smooth, Wanted};

const NO_PALETTE: Flaw = Flaw("Smooth art needs a palette");

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Flaw(pub &'static str);

pub struct Piece<'a> {
    pub name: &'a str,
    spot: Spot,
    size: Size,
    left: i32,
    top: i32,
}

pub struct SmoothLook<'a> {
    pub layers: &'a [Layer],
    pub names: Option<&'a [String]>,
    pub colours: Colours,
    pub size: usize,
    pub scale: Scale,
    pub edges: Edges,
}

pub struct ClassicLook<'a> {
    pub layers: &'a [Layer],
    pub shades: &'a [Layer],
    pub names: &'a [String],
    pub palette: &'a ClassicPalette,
    pub colours: Colours,
}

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

struct Strip<'a> {
    inks: &'a mut [Ink],
    stride: usize,
    left: usize,
}

impl Strip<'_> {
    #[inline]
    fn row(&mut self, row: usize, width: usize) -> Option<&mut [Ink]> {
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

impl<'a> Atlas<'a> {
    pub fn smooth(look: &SmoothLook<'a>) -> Result<Self, Flaw> {
        let SmoothLook {
            layers,
            names,
            colours,
            size,
            scale,
            edges,
        } = *look;
        let inks = layers.first().and_then(|layer| layer.inks(colours));
        let smooth = Smooth::new(&Wanted {
            layers,
            names,
            inks: inks.ok_or(NO_PALETTE)?,
            size,
            scale,
            edges,
        })?;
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

    pub fn classic(look: &ClassicLook<'a>) -> Result<Self, Flaw> {
        let classic = Classic::new(look);
        let width = shelves::PAGE_SIDE;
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

#[cfg(test)]
pub(crate) mod fixtures;
#[cfg(test)]
mod tests;
