use alloc::{borrow::ToOwned as _, string::String, vec::Vec};

use super::{
    flaw::Flaw,
    ink::{Colours, Ink, inks, ramp_tint},
    reader::Reader,
    unpack::Unpacker,
};

const ZSTANDARD: [u8; 4] = [0x28, 0xb5, 0x2f, 0xfd];
const HEADER: usize = 4;
const CUT_SHORT: Flaw = Flaw("The layer cannot be unpacked");
const MALFORMED: Flaw = Flaw("The layer has a malformed index");
const WRONG_SIZE: Flaw = Flaw("The layer holds a different number of pixels than its index says");

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub(super) struct Cut {
    pub(super) x: usize,
    pub(super) y: usize,
    pub(super) width: usize,
    pub(super) height: usize,
    start: usize,
}

pub(super) struct Frame {
    pub(super) name: String,
    pub(super) cut: Cut,
}

pub(super) struct Known<'a>(Vec<&'a Frame>);

impl<'a> Known<'a> {
    pub(super) fn frame(&self, name: &str) -> Option<&'a Frame> {
        let place = self
            .0
            .binary_search_by(|frame| frame.name.as_str().cmp(name));
        self.0.get(place.ok()?).copied()
    }
}

#[derive(Default)]
struct Palette {
    inks: Vec<Ink>,
    kits: [Vec<usize>; 2],
    tones: Vec<f64>,
}

#[derive(Default)]
struct Index {
    frames: Vec<Frame>,
    pixels: usize,
    palette: Option<Palette>,
    match_pixels: Option<u32>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Depth {
    Left,
    Read,
}

#[derive(Clone, Copy)]
pub(super) enum Plane {
    Index,
    Code,
    Depth,
}

pub struct Layer {
    bytes: Vec<u8>,
    planes: usize,
    index: Index,
}

fn cut(reader: &mut Reader) -> Option<Cut> {
    let numbers: Vec<usize> = reader.numbers()?;
    let [x, y, width, height, start] = *numbers.as_slice() else {
        return None;
    };
    Some(Cut {
        x,
        y,
        width,
        height,
        start,
    })
}

fn palette(reader: &mut Reader) -> Option<Palette> {
    let mut palette = Palette::default();
    let [first, second] = &mut palette.kits;
    let (inks_of, tones) = (&mut palette.inks, &mut palette.tones);
    reader.record(|reader, key| {
        match key {
            "colors" => *inks_of = inks(reader)?,
            "kit1" => *first = reader.numbers()?,
            "kit2" => *second = reader.numbers()?,
            "tones" => *tones = reader.list(Reader::real)?,
            _ => return None,
        }
        Some(())
    })?;
    Some(palette)
}

fn index(text: &[u8]) -> Option<Index> {
    let mut index = Index::default();
    let mut reader = Reader::new(text);
    reader.record(|reader, key| {
        match key {
            "frames" => reader.record(|reader, name| {
                let (name, cut) = (name.to_owned(), cut(reader)?);
                index.frames.push(Frame { name, cut });
                Some(())
            })?,
            "pixels" => index.pixels = reader.number()?,
            "palette" => index.palette = Some(palette(reader)?),
            "matchPixels" => index.match_pixels = Some(reader.number()?),
            _ => return None,
        }
        Some(())
    })?;
    reader.is_done().then_some(index)
}

#[must_use]
pub fn is_packed(file: &[u8]) -> bool {
    file.starts_with(&ZSTANDARD)
}

impl Layer {
    pub fn open(packed: &[u8], depth: Depth) -> Result<Self, Flaw> {
        let mut unpacker = Unpacker::new(packed).ok_or(CUT_SHORT)?;
        let head = unpacker.up_to(HEADER).and_then(<[u8]>::first_chunk);
        let length = u32::from_le_bytes(*head.ok_or(CUT_SHORT)?);
        let planes = usize::try_from(length).map_or(usize::MAX, |length| length + HEADER);
        let text = unpacker.up_to(planes).ok_or(CUT_SHORT)?;
        let index = text.get(HEADER..planes).and_then(index).ok_or(MALFORMED)?;
        let size = |count: usize| index.pixels.checked_mul(count)?.checked_add(planes);
        if size(3) != Some(unpacker.total()) {
            return Err(WRONG_SIZE);
        }
        let wanted = match depth {
            Depth::Left => size(2),
            Depth::Read => size(3),
        };
        let wanted = wanted.ok_or(WRONG_SIZE)?;
        unpacker.up_to(wanted).ok_or(CUT_SHORT)?;
        Ok(Self {
            bytes: unpacker.into_bytes(wanted),
            planes,
            index,
        })
    }

    #[must_use]
    pub const fn match_pixels(&self) -> Option<u32> {
        self.index.match_pixels
    }

    pub(super) fn frames(&self) -> &[Frame] {
        &self.index.frames
    }

    pub(super) fn known(&self) -> Known<'_> {
        let mut frames: Vec<&Frame> = self.index.frames.iter().collect();
        frames.sort_unstable_by(|a, b| a.name.cmp(&b.name));
        Known(frames)
    }

    #[inline]
    pub(super) fn row(&self, plane: Plane, cut: &Cut, row: usize) -> &[u8] {
        let skipped = match plane {
            Plane::Index => 0,
            Plane::Code => self.index.pixels,
            Plane::Depth => self.index.pixels * 2,
        };
        let start = self.planes + skipped + cut.start + row * cut.width;
        let row = self.bytes.get(start..start + cut.width);
        row.unwrap_or_default()
    }

    pub(super) fn inks(&self, colours: Colours) -> Option<[Ink; 256]> {
        let palette = self.index.palette.as_ref()?;
        let mut table = [Ink::default(); 256];
        for (slot, ink) in table.iter_mut().skip(1).zip(&palette.inks) {
            *slot = *ink;
        }
        let kits = palette
            .kits
            .iter()
            .zip([colours.primary, colours.secondary]);
        for (kit, colour) in kits {
            for (step, place) in kit.iter().enumerate() {
                let tone = palette.tones.get(step).copied().unwrap_or(1.0);
                if let Some(slot) = table.get_mut(place + 1) {
                    *slot = ramp_tint(colour, tone);
                }
            }
        }
        Some(table)
    }
}
