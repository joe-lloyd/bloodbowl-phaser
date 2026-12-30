use alloc::{string::String, vec::Vec};
use core::cmp::Reverse;

use super::{
    flaw::Flaw,
    ink::{Colours, Ink},
    lanes::{packed, softened, spread},
    layer::{Cut, Frame, Layer, Plane},
    piece::{Piece, Strip},
    shelves::{PAGE_SIDE, Size, Spot},
    squeeze::{EIGHTHS, Squeezed, Squeezer},
};
use crate::maths::{floor, square_root, whole};

const NO_PALETTE: Flaw = Flaw("Smooth art needs a palette");
const UNEVEN: Flaw = Flaw("Art that is scaled needs a frame size in steps of eight");

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Edges {
    Premultiplied,
    Straight,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Scale(usize);

pub struct SmoothLook<'a> {
    pub layers: &'a [Layer],
    pub names: Option<&'a [String]>,
    pub colours: Colours,
    pub size: usize,
    pub scale: Scale,
    pub edges: Edges,
}

struct Cell<'a> {
    layer: &'a Layer,
    frame: &'a Frame,
    corner: (usize, usize),
    size: Size,
}

pub(super) struct Smooth<'a> {
    cells: Vec<Cell<'a>>,
    inks: [Ink; 256],
    scale: Scale,
    edges: Edges,
    squeezer: Squeezer,
}

impl Edges {
    pub(super) fn read(word: &str) -> Option<Self> {
        match word {
            "premultiplied" => Some(Self::Premultiplied),
            "straight" => Some(Self::Straight),
            _ => None,
        }
    }
}

impl Scale {
    pub const FULL: Self = Self(EIGHTHS);

    pub const STEPS: [Self; 5] = [Self(4), Self(5), Self(6), Self(7), Self::FULL];

    #[must_use]
    pub fn of_eighths(count: usize) -> Option<Self> {
        Self::STEPS.into_iter().find(|step| step.0 == count)
    }

    #[must_use]
    pub const fn eighths(self) -> usize {
        self.0
    }

    #[must_use]
    pub fn share(self) -> f64 {
        u32::try_from(self.0).map_or(1.0, f64::from) / 8.0
    }

    const fn of(self, length: usize) -> usize {
        length * self.0 / EIGHTHS
    }

    const fn cells(self) -> (usize, usize) {
        if self.0 < EIGHTHS {
            (2, EIGHTHS)
        } else {
            (1, 1)
        }
    }
}

fn cell_of<'a>(layer: &'a Layer, frame: &'a Frame, wanted: &SmoothLook) -> Cell<'a> {
    let (margin, step) = wanted.scale.cells();
    let low = |from: usize| from.saturating_sub(margin) / step * step;
    let high = |to: usize| (to + margin).next_multiple_of(step).min(wanted.size);
    let Cut {
        x,
        y,
        width,
        height,
        ..
    } = frame.cut;
    Cell {
        layer,
        frame,
        corner: (low(x), low(y)),
        size: Size {
            width: wanted.scale.of(high(x + width).saturating_sub(low(x))),
            height: wanted.scale.of(high(y + height).saturating_sub(low(y))),
        },
    }
}

fn cells_of<'a>(wanted: &SmoothLook<'a>) -> Vec<Cell<'a>> {
    let mut cells: Vec<Cell> = Vec::new();
    for layer in wanted.layers {
        let frames: Vec<&Frame> = wanted.names.map_or_else(
            || layer.frames().iter().collect(),
            |names| {
                let known = layer.known();
                names.iter().filter_map(|name| known.frame(name)).collect()
            },
        );
        let new = frames
            .into_iter()
            .map(|frame| cell_of(layer, frame, wanted));
        cells.extend(new);
    }
    cells
}

fn tallest_first(cells: Vec<Cell>) -> Vec<Cell> {
    let mut order: Vec<(Reverse<usize>, Reverse<usize>, usize)> = cells
        .iter()
        .enumerate()
        .map(|(index, cell)| (Reverse(cell.size.height), Reverse(cell.size.width), index))
        .collect();
    order.sort_unstable();
    let mut cells: Vec<Option<Cell>> = cells.into_iter().map(Some).collect();
    let sorted = order
        .into_iter()
        .filter_map(|(_, _, index)| cells.get_mut(index)?.take());
    sorted.collect()
}

impl<'a> Smooth<'a> {
    pub(super) fn new(wanted: &SmoothLook<'a>) -> Result<Self, Flaw> {
        let SmoothLook {
            layers,
            colours,
            size,
            scale,
            edges,
            ..
        } = *wanted;
        let inks = layers.first().and_then(|layer| layer.inks(colours));
        let inks = inks.ok_or(NO_PALETTE)?;
        if scale != Scale::FULL && !size.is_multiple_of(EIGHTHS) {
            return Err(UNEVEN);
        }
        Ok(Self {
            cells: tallest_first(cells_of(wanted)),
            inks,
            scale,
            edges,
            squeezer: Squeezer::new(&inks, size),
        })
    }

    pub(super) fn sizes(&self) -> Vec<Size> {
        self.cells.iter().map(|cell| cell.size).collect()
    }

    pub(super) fn page_width(&self) -> usize {
        let sizes = self.cells.iter().map(|cell| cell.size);
        let widest = sizes.clone().map(|size| size.width).max().unwrap_or(1);
        let area: usize = sizes.map(|size| size.width * size.height).sum();
        let area = u32::try_from(area).map_or(f64::MAX, f64::from);
        let steps = whole(-floor(-square_root(area) * 1.1 / 8.0));
        let square = usize::try_from(steps).unwrap_or(0) * 8;
        square.max(widest.next_multiple_of(8)).min(PAGE_SIDE)
    }

    pub(super) fn piece(&self, index: usize, spot: Spot) -> Option<Piece<'a>> {
        let cell = self.cells.get(index)?;
        let place = |at: usize| i32::try_from(self.scale.of(at)).unwrap_or(i32::MAX);
        Some(Piece {
            name: &cell.frame.name,
            spot,
            size: cell.size,
            left: place(cell.corner.0),
            top: place(cell.corner.1),
        })
    }

    pub(super) fn draw(&mut self, index: usize, strip: &mut Strip) {
        let Some(cell) = self.cells.get(index) else {
            return;
        };
        if self.scale == Scale::FULL {
            self.draw_full(cell, strip);
            return;
        }
        let squeezed = Squeezed {
            layer: cell.layer,
            cut: cell.frame.cut,
            corner: cell.corner,
            width: cell.size.width,
            scale: self.scale.0,
        };
        self.squeezer.draw(&squeezed, strip);
    }

    fn draw_full(&self, cell: &Cell, strip: &mut Strip) {
        let cut = &cell.frame.cut;
        let (left, top) = (cut.x - cell.corner.0, cut.y - cell.corner.1);
        for row in 0..cut.height {
            let values = cell.layer.row(Plane::Index, cut, row);
            let alphas = cell.layer.row(Plane::Code, cut, row);
            let out = strip.row(top + row, left + cut.width).unwrap_or_default();
            let pixels = out.iter_mut().skip(left).zip(values).zip(alphas);
            for ((out, value), alpha) in pixels.filter(|((_, value), _)| **value > 0) {
                let ink = self.inks.get(usize::from(*value)).copied();
                *out = self.edged(ink.unwrap_or_default(), *alpha);
            }
        }
    }

    fn edged(&self, ink: Ink, alpha: u8) -> Ink {
        match self.edges {
            Edges::Premultiplied => packed(softened(spread(ink), u64::from(alpha))),
            Edges::Straight => {
                let [red, green, blue, _] = ink;
                [red, green, blue, alpha]
            }
        }
    }
}
