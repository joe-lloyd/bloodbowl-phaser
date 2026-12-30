use alloc::{borrow::ToOwned as _, string::String, vec::Vec};

use super::{
    colour::{Paint, Stroke},
    geometry::{Point, Size},
    textures::Page,
};
use crate::maths::{floor, whole};

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum Weight {
    #[default]
    Normal,
    Bold,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Font {
    pub family: String,
    pub size: f64,
    pub weight: Weight,
}

impl Default for Font {
    fn default() -> Self {
        Self {
            family: "Courier".to_owned(),
            size: 16.0,
            weight: Weight::Normal,
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Shadow {
    pub offset: Point,
    pub paint: Paint,
}

#[derive(Clone, Debug, PartialEq)]
pub struct TextStyle {
    pub font: Font,
    pub paint: Paint,
    pub stroke: Option<Stroke>,
    pub background: Option<Paint>,
    pub padding: Size,
    pub shadow: Option<Shadow>,
    pub resolution: f64,
}

impl Default for TextStyle {
    fn default() -> Self {
        Self {
            font: Font::default(),
            paint: Paint::solid(0x00ff_ffff),
            stroke: None,
            background: None,
            padding: Size::default(),
            shadow: None,
            resolution: 1.0,
        }
    }
}

#[derive(Clone, Copy, Debug)]
pub struct FontHeight {
    pub ascent: f64,
    pub descent: f64,
}

pub trait Fonts {
    fn height(&self, font: &Font) -> FontHeight;
    fn width(&self, font: &Font, text: &str) -> f64;
}

#[derive(Clone, Debug, PartialEq)]
pub struct TextLine {
    pub text: String,
    pub at: Point,
}

#[derive(Clone, Debug, PartialEq)]
pub struct TextRequest {
    pub page: Page,
    pub style: TextStyle,
    pub lines: Vec<TextLine>,
}

pub(super) struct Text {
    pub(super) style: TextStyle,
    pub(super) page: Page,
    pub(super) size: Size,
}

pub(super) struct Layout {
    pub(super) size: Size,
    pub(super) pixels: (u32, u32),
    pub(super) lines: Vec<TextLine>,
}

pub(super) fn layout(fonts: &dyn Fonts, style: &TextStyle, text: &str) -> Layout {
    let FontHeight { ascent, descent } = fonts.height(&style.font);
    let border = style.stroke.map_or(0.0, |stroke| stroke.width);
    let line_height = ascent + descent + border;
    let mut size = Size::default();
    let mut lines = Vec::new();
    for line in text.lines() {
        let width = -floor(-(fonts.width(&style.font, line) + border));
        let at = Point::new(
            floor(border / 2.0 + 0.5),
            floor(border / 2.0 + size.height + ascent + 0.5),
        );
        lines.push(TextLine {
            text: line.to_owned(),
            at,
        });
        size.width = size.width.max(width);
        size.height += line_height;
    }
    size.width += 2.0 * style.padding.width;
    size.height += 2.0 * style.padding.height;
    let pixels = |length: f64| {
        u32::try_from(whole(length * style.resolution)).map_or(1, |length| length.max(1))
    };
    Layout {
        size,
        pixels: (pixels(size.width), pixels(size.height)),
        lines,
    }
}
