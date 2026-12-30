use alloc::{vec, vec::Vec};
use core::mem;

use super::{
    Strip,
    ink::Ink,
    lanes::{softened, spread, whole_pixel},
    layer::{Cut, Layer, Plane},
};

pub(super) const EIGHTHS: usize = 8;

pub(super) struct Squeezed<'a> {
    pub(super) layer: &'a Layer,
    pub(super) cut: Cut,
    pub(super) corner: (usize, usize),
    pub(super) width: usize,
    pub(super) scale: usize,
}

pub(super) struct Squeezer {
    inks: [u64; 256],
    line: Vec<u64>,
    now: Vec<u64>,
    next: Vec<u64>,
}

#[derive(Clone, Copy)]
struct Shares {
    near: u64,
    far: u64,
}

type Weights<const SCALE: usize> = [[u64; EIGHTHS]; SCALE];

const HALF: Weights<4> = [
    [4, 4, 0, 0, 0, 0, 0, 0],
    [0, 0, 4, 4, 0, 0, 0, 0],
    [0, 0, 0, 0, 4, 4, 0, 0],
    [0, 0, 0, 0, 0, 0, 4, 4],
];
const FIVE_EIGHTHS: Weights<5> = [
    [5, 3, 0, 0, 0, 0, 0, 0],
    [0, 2, 5, 1, 0, 0, 0, 0],
    [0, 0, 0, 4, 4, 0, 0, 0],
    [0, 0, 0, 0, 1, 5, 2, 0],
    [0, 0, 0, 0, 0, 0, 3, 5],
];
const SIX_EIGHTHS: Weights<6> = [
    [6, 2, 0, 0, 0, 0, 0, 0],
    [0, 4, 4, 0, 0, 0, 0, 0],
    [0, 0, 2, 6, 0, 0, 0, 0],
    [0, 0, 0, 0, 6, 2, 0, 0],
    [0, 0, 0, 0, 0, 4, 4, 0],
    [0, 0, 0, 0, 0, 0, 2, 6],
];
const SEVEN_EIGHTHS: Weights<7> = [
    [7, 1, 0, 0, 0, 0, 0, 0],
    [0, 6, 2, 0, 0, 0, 0, 0],
    [0, 0, 5, 3, 0, 0, 0, 0],
    [0, 0, 0, 4, 4, 0, 0, 0],
    [0, 0, 0, 0, 3, 5, 0, 0],
    [0, 0, 0, 0, 0, 2, 6, 0],
    [0, 0, 0, 0, 0, 0, 1, 7],
];

impl Squeezer {
    pub(super) fn new(inks: &[Ink; 256], size: usize) -> Self {
        Self {
            inks: inks.map(spread),
            line: vec![0; size],
            now: vec![0; size],
            next: vec![0; size],
        }
    }

    fn soften(&mut self, squeezed: &Squeezed, row: usize) {
        let Squeezed {
            layer, cut, corner, ..
        } = squeezed;
        let values = layer.row(Plane::Index, cut, row);
        let alphas = layer.row(Plane::Code, cut, row);
        let line = self.line.iter_mut().skip(cut.x - corner.0);
        for ((pixel, value), alpha) in line.zip(values).zip(alphas) {
            let ink = self.inks.get(usize::from(*value)).copied();
            *pixel = softened(ink.unwrap_or(0), u64::from(*alpha));
        }
    }

    fn add<const SCALE: usize>(&mut self, table: &Weights<SCALE>, shares: Shares) {
        let sources = self.line.as_chunks::<EIGHTHS>().0;
        let nows = self.now.as_chunks_mut::<SCALE>().0;
        let nexts = self.next.as_chunks_mut::<SCALE>().0;
        for ((source, now), next) in sources.iter().zip(nows).zip(nexts) {
            if source.iter().fold(0, |any, pixel| any | pixel) == 0 {
                continue;
            }
            for ((weights, now), next) in table.iter().zip(now).zip(next) {
                let parts = source.iter().zip(weights);
                let sum = parts.fold(0_u64, |sum, (pixel, weight)| {
                    sum.wrapping_add(pixel.wrapping_mul(*weight))
                });
                *now = now.wrapping_add(sum.wrapping_mul(shares.near));
                *next = next.wrapping_add(sum.wrapping_mul(shares.far));
            }
        }
    }

    fn flush(&mut self, width: usize, out: Option<&mut [Ink]>) {
        for (ink, sum) in out.into_iter().flatten().zip(&self.now) {
            *ink = whole_pixel(*sum);
        }
        mem::swap(&mut self.now, &mut self.next);
        self.next.iter_mut().take(width).for_each(|sum| *sum = 0);
    }

    pub(super) fn draw(&mut self, squeezed: &Squeezed, strip: &mut Strip) {
        let Squeezed {
            cut, corner, scale, ..
        } = squeezed;
        let (width, scale) = (squeezed.width, *scale);
        self.line.fill(0);
        self.now.fill(0);
        self.next.fill(0);
        let mut current = 0;
        for row in 0..cut.height {
            let start = (cut.y + row - corner.1) * scale;
            while current < start / EIGHTHS {
                self.flush(width, strip.row(current, width));
                current += 1;
            }
            self.soften(squeezed, row);
            let near = scale.min(EIGHTHS - start % EIGHTHS);
            let shares = [near, scale - near].map(|share| u64::try_from(share).unwrap_or(0));
            let [near, far] = shares;
            let shares = Shares { near, far };
            match scale {
                4 => self.add(&HALF, shares),
                5 => self.add(&FIVE_EIGHTHS, shares),
                6 => self.add(&SIX_EIGHTHS, shares),
                _ => self.add(&SEVEN_EIGHTHS, shares),
            }
        }
        self.flush(width, strip.row(current, width));
        self.flush(width, strip.row(current + 1, width));
    }
}
