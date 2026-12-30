use alloc::vec::Vec;

use super::{ink::Ink, palette::ClassicPalette, piece::Strip, shelves::Size};

#[derive(Clone, Copy, Default)]
struct Cell {
    ink: u16,
    code: u8,
    is_solid: bool,
}

struct Near {
    cell: Cell,
    left: Cell,
    right: Cell,
    up: Cell,
    down: Cell,
}

#[derive(Default)]
pub(super) struct Finisher {
    cells: Vec<Cell>,
    next: Vec<Cell>,
    stride: usize,
}

fn near_row(cells: &[Cell], stride: usize, row: usize) -> impl Iterator<Item = Near> {
    let line = |row: usize| {
        let start = row * stride;
        cells.get(start..start + stride).unwrap_or_default()
    };
    let (up, down) = (line(row).iter().skip(1), line(row + 2).iter().skip(1));
    let middle = line(row + 1).array_windows();
    let near = middle.zip(up).zip(down);
    near.map(|(([left, cell, right], up), down)| Near {
        cell: *cell,
        left: *left,
        right: *right,
        up: *up,
        down: *down,
    })
}

fn despeckled(near: &Near, palette: &ClassicPalette) -> u16 {
    let Near {
        cell,
        left,
        right,
        up,
        down,
    } = near;
    let is_even = left.ink == right.ink && up.ink == down.ink && left.ink == up.ink;
    let is_speck = is_even && left.ink != cell.ink;
    if is_speck && cell.is_solid && !palette.keep.contains(&cell.ink) {
        left.ink
    } else {
        cell.ink
    }
}

const fn meets(cell: Cell, other: Cell) -> bool {
    let is_seam = cell.code != other.code && cell.code != 0 && other.code != 0;
    is_seam && cell.ink == other.ink && other.is_solid
}

fn lined(near: &Near, palette: &ClassicPalette) -> u16 {
    let cell = near.cell;
    if cell.is_solid && (meets(cell, near.right) || meets(cell, near.up)) {
        palette.darker(cell.ink)
    } else {
        cell.ink
    }
}

fn outlined(near: &Near, palette: &ClassicPalette) -> Option<u16> {
    if near.cell.is_solid {
        Some(near.cell.ink)
    } else if near.left.is_solid {
        Some(palette.edge(near.left.ink))
    } else if near.down.is_solid {
        Some(palette.edge(near.down.ink))
    } else {
        (near.right.is_solid || near.up.is_solid).then_some(palette.outline)
    }
}

impl Finisher {
    pub(super) fn start(&mut self, window: Size, void: u16) {
        self.stride = window.width + 2;
        self.cells.clear();
        let cell = Cell {
            ink: void,
            ..Cell::default()
        };
        self.cells.resize(self.stride * (window.height + 2), cell);
    }

    pub(super) fn put(&mut self, row: usize, dots: impl Iterator<Item = (u8, u8)>) {
        let cells = self.cells.iter_mut().skip((row + 2) * self.stride + 2);
        for (cell, (value, code)) in cells.zip(dots) {
            if let Some(ink) = value.checked_sub(1) {
                *cell = Cell {
                    ink: u16::from(ink),
                    code,
                    is_solid: true,
                };
            }
        }
    }

    fn pass(&mut self, palette: &ClassicPalette, change: fn(&Near, &ClassicPalette) -> u16) {
        let stride = self.stride;
        self.next.clone_from(&self.cells);
        for (row, line) in self.next.chunks_exact_mut(stride).skip(1).enumerate() {
            let near = near_row(&self.cells, stride, row);
            for (cell, near) in line.iter_mut().skip(1).zip(near) {
                cell.ink = change(&near, palette);
            }
        }
        core::mem::swap(&mut self.cells, &mut self.next);
    }

    pub(super) fn finish(&mut self, palette: &ClassicPalette, inks: &[Ink], strip: &mut Strip) {
        self.pass(palette, despeckled);
        self.pass(palette, lined);
        let width = self.stride - 2;
        let rows = (self.cells.len() / self.stride).saturating_sub(2);
        for row in 0..rows {
            let out = strip.row(row, width).unwrap_or_default();
            for (out, near) in out.iter_mut().zip(near_row(&self.cells, self.stride, row)) {
                if let Some(ink) = outlined(&near, palette) {
                    *out = inks.get(usize::from(ink)).copied().unwrap_or_default();
                }
            }
        }
    }
}
