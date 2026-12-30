use alloc::{vec, vec::Vec};
use core::mem;

use super::{
    Strip,
    ink::Ink,
    lanes::{softened, spread, whole_pixel},
    layer::{Cut, Layer, Plane},
};

pub(super) const EIGHTHS: usize = 8;

const EMPTY: [u8; EIGHTHS] = [0; EIGHTHS];

pub(super) struct Squeezed<'a> {
    pub(super) layer: &'a Layer,
    pub(super) cut: Cut,
    pub(super) corner: (usize, usize),
    pub(super) width: usize,
    pub(super) scale: usize,
}

pub(super) struct Squeezer {
    inks: [u64; 256],
    now: Vec<u64>,
    next: Vec<u64>,
}

#[derive(Clone, Copy)]
struct Shares {
    near: u64,
    far: u64,
}

struct Row<'a> {
    values: &'a [u8],
    alphas: &'a [u8],
    now: &'a mut [u64],
    next: &'a mut [u64],
}

type Weights<const SCALE: usize> = [(usize, [u64; 3]); SCALE];

const HALF: Weights<4> = [
    (0, [4, 4, 0]),
    (2, [4, 4, 0]),
    (4, [4, 4, 0]),
    (5, [0, 4, 4]),
];
const FIVE_EIGHTHS: Weights<5> = [
    (0, [5, 3, 0]),
    (1, [2, 5, 1]),
    (3, [4, 4, 0]),
    (4, [1, 5, 2]),
    (5, [0, 3, 5]),
];
const SIX_EIGHTHS: Weights<6> = [
    (0, [6, 2, 0]),
    (1, [4, 4, 0]),
    (2, [2, 6, 0]),
    (4, [6, 2, 0]),
    (5, [4, 4, 0]),
    (5, [0, 2, 6]),
];
const SEVEN_EIGHTHS: Weights<7> = [
    (0, [7, 1, 0]),
    (1, [6, 2, 0]),
    (2, [5, 3, 0]),
    (3, [4, 4, 0]),
    (4, [3, 5, 0]),
    (5, [2, 6, 0]),
    (5, [0, 1, 7]),
];

fn squeeze<const SCALE: usize>(sums: &[u64], table: &Weights<SCALE>, out: &mut [Ink]) {
    let groups = sums.as_chunks::<EIGHTHS>().0.iter();
    for (group, out) in groups.zip(out.as_chunks_mut::<SCALE>().0) {
        if group.iter().fold(0, |any, sum| any | sum) == 0 {
            continue;
        }
        for (ink, (first, weights)) in out.iter_mut().zip(table) {
            let parts = group.iter().skip(*first).zip(weights);
            let sum = parts.fold(0_u64, |sum, (part, weight)| {
                sum.wrapping_add(part.wrapping_mul(*weight))
            });
            *ink = whole_pixel(sum);
        }
    }
}

impl Row<'_> {
    #[inline]
    fn add(self, inks: &[u64; 256], shares: Shares) {
        let sums = self.now.iter_mut().zip(self.next);
        for (((now, next), value), alpha) in sums.zip(self.values).zip(self.alphas) {
            let ink = inks.get(usize::from(*value)).copied();
            let pixel = softened(ink.unwrap_or(0), u64::from(*alpha));
            *now = now.wrapping_add(pixel.wrapping_mul(shares.near));
            *next = next.wrapping_add(pixel.wrapping_mul(shares.far));
        }
    }
}

impl Squeezer {
    pub(super) fn new(inks: &[Ink; 256], size: usize) -> Self {
        Self {
            inks: inks.map(spread),
            now: vec![0; size],
            next: vec![0; size],
        }
    }

    fn add(&mut self, squeezed: &Squeezed, row: usize, shares: Shares) {
        let Squeezed {
            layer, cut, corner, ..
        } = squeezed;
        let line = cut.x - corner.0..cut.x - corner.0 + cut.width;
        let now = self.now.get_mut(line.clone()).unwrap_or_default();
        let next = self.next.get_mut(line).unwrap_or_default();
        let (values, last_values) = layer.row(Plane::Index, cut, row).as_chunks::<EIGHTHS>();
        let (alphas, last_alphas) = layer.row(Plane::Code, cut, row).as_chunks::<EIGHTHS>();
        let (now, last_now) = now.as_chunks_mut::<EIGHTHS>();
        let (next, last_next) = next.as_chunks_mut::<EIGHTHS>();
        for (((values, alphas), now), next) in values.iter().zip(alphas).zip(now).zip(next) {
            if *values != EMPTY {
                Row {
                    values,
                    alphas,
                    now,
                    next,
                }
                .add(&self.inks, shares);
            }
        }
        Row {
            values: last_values,
            alphas: last_alphas,
            now: last_now,
            next: last_next,
        }
        .add(&self.inks, shares);
    }

    fn flush(&mut self, scale: usize, out: Option<&mut [Ink]>) {
        let out = out.unwrap_or_default();
        let span = out.len() / scale * EIGHTHS;
        match scale {
            4 => squeeze(&self.now, &HALF, out),
            5 => squeeze(&self.now, &FIVE_EIGHTHS, out),
            6 => squeeze(&self.now, &SIX_EIGHTHS, out),
            _ => squeeze(&self.now, &SEVEN_EIGHTHS, out),
        }
        mem::swap(&mut self.now, &mut self.next);
        if let Some(used) = self.next.get_mut(..span) {
            used.fill(0);
        }
    }

    pub(super) fn draw(&mut self, squeezed: &Squeezed, strip: &mut Strip) {
        let Squeezed {
            cut, corner, width, ..
        } = squeezed;
        let scale = squeezed.scale;
        self.now.fill(0);
        self.next.fill(0);
        let mut current = 0;
        for row in 0..cut.height {
            let start = (cut.y + row - corner.1) * scale;
            while current < start / EIGHTHS {
                self.flush(scale, strip.row(current, *width));
                current += 1;
            }
            let near = scale.min(EIGHTHS - start % EIGHTHS);
            let [near, far] =
                [near, scale - near].map(|share| u64::try_from(share).unwrap_or(0));
            self.add(squeezed, row, Shares { near, far });
        }
        self.flush(scale, strip.row(current, *width));
        self.flush(scale, strip.row(current + 1, *width));
    }
}
