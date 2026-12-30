use alloc::vec::Vec;
use core::iter;

use super::{
    ink::{Colours, Ink, inks, ramp_tint},
    reader::Reader,
};

const KIT_TONES: [f64; 3] = [0.42 / 0.96, 0.68 / 0.96, 1.0];

#[derive(Default)]
pub(super) struct ClassicPalette {
    inks: Vec<Ink>,
    kits: [Vec<u16>; 2],
    pub(super) keep: Vec<u16>,
    darker: Vec<u16>,
    ramp_dark: Vec<u16>,
    pub(super) outline: u16,
    pub(super) void: u16,
    pub(super) is_finished: bool,
}

fn kits(reader: &mut Reader) -> Option<[Vec<u16>; 2]> {
    let mut kits = <[Vec<u16>; 2]>::default();
    let [first, second] = &mut kits;
    reader.record(|reader, key| {
        match key {
            "kit1" => *first = reader.numbers()?,
            "kit2" => *second = reader.numbers()?,
            _ => return None,
        }
        Some(())
    })?;
    Some(kits)
}

impl ClassicPalette {
    pub(super) fn read(reader: &mut Reader) -> Option<Self> {
        let mut palette = Self::default();
        reader.record(|reader, key| {
            match key {
                "colors" => palette.inks = inks(reader)?,
                "keep" => palette.keep = reader.numbers()?,
                "darker" => palette.darker = reader.numbers()?,
                "rampDark" => palette.ramp_dark = reader.numbers()?,
                "outline" => palette.outline = reader.number()?,
                "void" => palette.void = reader.number()?,
                "kit" => palette.kits = kits(reader)?,
                "prefinished" => palette.is_finished = reader.flag()?,
                _ => return None,
            }
            Some(())
        })?;
        Some(palette)
    }

    pub(super) fn darker(&self, ink: u16) -> u16 {
        let darker = self.darker.get(usize::from(ink));
        darker.copied().unwrap_or(self.outline)
    }

    pub(super) fn edge(&self, ink: u16) -> u16 {
        let edge = self.ramp_dark.get(usize::from(ink));
        edge.copied().unwrap_or(self.outline)
    }

    pub(super) fn painted(&self, colours: Colours) -> Vec<Ink> {
        let mut table = self.inks.clone();
        let kits = self.kits.iter().zip([colours.primary, colours.secondary]);
        for (kit, colour) in kits {
            let tones = KIT_TONES.into_iter().chain(iter::repeat(1.0));
            for (place, tone) in kit.iter().zip(tones) {
                if let Some(slot) = table.get_mut(usize::from(*place)) {
                    *slot = ramp_tint(colour, tone);
                }
            }
        }
        table
    }
}
