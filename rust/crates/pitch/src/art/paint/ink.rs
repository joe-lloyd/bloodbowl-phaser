use alloc::vec::Vec;

use super::reader::Reader;
use crate::maths::{floor, lerp, whole};

type Rgb = [f64; 3];

const SHADE: Rgb = [20.0, 12.0, 26.0];
const SHADOW: Rgb = [34.0, 18.0, 48.0];
const LIGHT: Rgb = [255.0, 238.0, 216.0];
const OPAQUE: u8 = 255;

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Colours {
    pub primary: u32,
    pub secondary: u32,
}

pub(super) type Ink = [u8; 4];

fn mix(from: Rgb, to: Rgb, share: f64) -> Rgb {
    let [red, green, blue] = from;
    let [to_red, to_green, to_blue] = to;
    [
        lerp(red, to_red, share),
        lerp(green, to_green, share),
        lerp(blue, to_blue, share),
    ]
}

fn clamped(value: f64) -> u8 {
    let low = floor(value);
    let rest = value - low;
    let low = whole(low);
    let is_up = rest > 0.5 || (rest >= 0.5 && low & 1 == 1);
    u8::try_from((low + i32::from(is_up)).clamp(0, 255)).unwrap_or(OPAQUE)
}

fn opaque(colour: u32) -> Ink {
    let [_, red, green, blue] = colour.to_be_bytes();
    [red, green, blue, OPAQUE]
}

pub(super) fn ramp_tint(colour: u32, tone: f64) -> Ink {
    let [_, red, green, blue] = colour.to_be_bytes();
    let plain = [red, green, blue].map(f64::from);
    let stops = [
        (0.0, mix(plain, SHADE, 0.8)),
        (0.5, mix(plain, SHADOW, 0.45)),
        (0.78, plain),
        (1.0, mix(plain, LIGHT, 0.38)),
    ];
    let [.., (_, brightest)] = stops;
    let tint = stops
        .iter()
        .zip(stops.iter().skip(1))
        .find(|(_, (end, _))| tone <= *end)
        .map_or(brightest, |((from, low), (end, high))| {
            mix(*low, *high, (tone - from) / (end - from))
        });
    let [red, green, blue] = tint.map(clamped);
    [red, green, blue, OPAQUE]
}

fn hex(text: &str) -> Option<Ink> {
    let digits = text.strip_prefix('#').filter(|digits| digits.len() == 6)?;
    u32::from_str_radix(digits, 16).ok().map(opaque)
}

pub(super) fn inks(reader: &mut Reader) -> Option<Vec<Ink>> {
    reader.list(|reader| hex(reader.text()?))
}
