use alloc::{collections::BTreeMap, vec::Vec};
use core::iter;

use super::{
    ClassicLook, Colours, Piece, Strip,
    finish::Finisher,
    ink::{Ink, inks, ramp_tint},
    layer::{Cut, Layer, Plane},
    reader::Reader,
    shelves::{Size, Spot},
};

const KIT_TONES: [f64; 3] = [0.42 / 0.96, 0.68 / 0.96, 1.0];

#[derive(Default)]
pub struct ClassicPalette {
    inks: Vec<Ink>,
    kits: [Vec<u16>; 2],
    pub(super) keep: Vec<u16>,
    darker: Vec<u16>,
    ramp_dark: Vec<u16>,
    pub(super) outline: u16,
    void: u16,
    is_finished: bool,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
struct Area {
    x: usize,
    y: usize,
    right: usize,
    bottom: usize,
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum Role {
    Base,
    Part,
    Shade,
}

struct Part<'a> {
    layer: &'a Layer,
    cut: Cut,
    role: Role,
}

struct Figure<'a> {
    name: &'a str,
    parts: Vec<Part<'a>>,
    area: Area,
    drawn: Area,
}

#[derive(Clone, Copy, Default)]
struct Dot {
    value: u8,
    code: u8,
    depth: u8,
    is_base: bool,
}

pub(super) struct Classic<'a> {
    figures: Vec<Figure<'a>>,
    palette: &'a ClassicPalette,
    inks: Vec<Ink>,
    dots: Vec<Dot>,
    finisher: Finisher,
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

    fn painted(&self, colours: Colours) -> Vec<Ink> {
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

impl Area {
    const fn of(cut: &Cut) -> Self {
        Self {
            x: cut.x,
            y: cut.y,
            right: cut.x + cut.width,
            bottom: cut.y + cut.height,
        }
    }

    fn joined(self, other: Self) -> Self {
        if self.right == 0 {
            return other;
        }
        if other.right == 0 {
            return self;
        }
        Self {
            x: self.x.min(other.x),
            y: self.y.min(other.y),
            right: self.right.max(other.right),
            bottom: self.bottom.max(other.bottom),
        }
    }

    const fn size(self) -> Size {
        Size {
            width: self.right - self.x,
            height: self.bottom - self.y,
        }
    }
}

impl Part<'_> {
    fn drawn(&self) -> Area {
        let rows = (0..self.cut.height).map(|row| {
            let values = self.layer.row(Plane::Index, &self.cut, row);
            let first = values.iter().position(|value| *value > 0);
            let last = values.iter().rposition(|value| *value > 0);
            first
                .zip(last)
                .map_or_else(Area::default, |(first, last)| Area {
                    x: self.cut.x + first,
                    y: self.cut.y + row,
                    right: self.cut.x + last + 1,
                    bottom: self.cut.y + row + 1,
                })
        });
        rows.fold(Area::default(), Area::joined)
    }

    fn put(&self, dots: &mut [Dot], row: usize) {
        let values = self.layer.row(Plane::Index, &self.cut, row);
        let codes = self.layer.row(Plane::Code, &self.cut, row);
        for ((dot, value), code) in dots.iter_mut().zip(values).zip(codes) {
            (dot.value, dot.code) = (*value, *code);
        }
    }

    fn lay(&self, dots: &mut [Dot], row: usize) {
        let values = self.layer.row(Plane::Index, &self.cut, row);
        let codes = self.layer.row(Plane::Code, &self.cut, row);
        let steps = self.layer.row(Plane::Depth, &self.cut, row);
        let mut depth = 0_u8;
        for (((dot, value), code), step) in dots.iter_mut().zip(values).zip(codes).zip(steps) {
            depth = depth.wrapping_add(*step);
            if *value > 0 && (dot.value == 0 || depth <= dot.depth) {
                *dot = Dot {
                    value: *value,
                    code: *code,
                    depth,
                    is_base: self.role == Role::Base,
                };
            }
        }
    }

    fn shade(&self, dots: &mut [Dot], row: usize) {
        let values = self.layer.row(Plane::Index, &self.cut, row);
        for (dot, value) in dots.iter_mut().zip(values) {
            if *value > 0 && dot.is_base {
                dot.value = *value;
            }
        }
    }
}

type Cuts<'a> = (&'a Layer, Role, BTreeMap<&'a str, Cut>);

fn cuts_of(layer: &Layer, role: Role) -> Cuts<'_> {
    let frames = layer.frames().iter();
    let cuts = frames.map(|frame| (frame.name.as_str(), frame.cut));
    (layer, role, cuts.collect())
}

fn figure_of<'a>(name: &'a str, layers: &[Cuts<'a>]) -> Figure<'a> {
    let parts = layers.iter().filter_map(|(layer, role, cuts)| {
        let cut = *cuts.get(name)?;
        Some(Part {
            layer,
            cut,
            role: *role,
        })
    });
    let parts: Vec<Part> = parts.collect();
    let solid = parts.iter().filter(|part| part.role != Role::Shade);
    let areas = solid.clone().map(|part| Area::of(&part.cut));
    let area = areas.fold(Area::default(), Area::joined);
    let drawn = solid.map(Part::drawn);
    let drawn = drawn.fold(Area::default(), Area::joined);
    Figure {
        name,
        parts,
        area,
        drawn,
    }
}

impl<'a> Classic<'a> {
    pub(super) fn new(look: &ClassicLook<'a>) -> Self {
        let roles = iter::once(Role::Base).chain(iter::repeat(Role::Part));
        let layers = look.layers.iter().zip(roles);
        let shades = look.shades.iter().map(|layer| (layer, Role::Shade));
        let cuts: Vec<Cuts> = layers
            .chain(shades)
            .map(|(layer, role)| cuts_of(layer, role))
            .collect();
        let names = look.names.iter();
        Self {
            figures: names.map(|name| figure_of(name, &cuts)).collect(),
            palette: look.palette,
            inks: look.palette.painted(look.colours),
            dots: Vec::new(),
            finisher: Finisher::default(),
        }
    }

    fn window(&self, figure: &Figure) -> Size {
        if self.palette.is_finished {
            return figure.area.size();
        }
        let Size { width, height } = figure.drawn.size();
        let margin = if width == 0 { 0 } else { 2 };
        Size {
            width: width + margin,
            height: height + margin,
        }
    }

    pub(super) fn sizes(&self) -> Vec<Size> {
        let windows = self.figures.iter().map(|figure| self.window(figure));
        let at_least_one = windows.map(|Size { width, height }| Size {
            width: width.max(1),
            height: height.max(1),
        });
        at_least_one.collect()
    }

    pub(super) fn piece(&self, index: usize, spot: Spot) -> Option<Piece<'a>> {
        let figure = self.figures.get(index)?;
        let Size { width, height } = self.window(figure);
        let place = |at: usize| i32::try_from(at).unwrap_or(i32::MAX);
        let (area, margin) = if self.palette.is_finished {
            (figure.area, 0)
        } else {
            (figure.drawn, i32::from(width > 0))
        };
        Some(Piece {
            name: figure.name,
            spot,
            size: Size {
                width: width.max(1),
                height: height.max(1),
            },
            left: place(area.x) - margin,
            top: place(area.y) - margin,
        })
    }

    fn compose(&mut self, index: usize) {
        let Some(Figure { parts, area, .. }) = self.figures.get(index) else {
            return;
        };
        let Size { width, height } = area.size();
        self.dots.clear();
        self.dots.resize(width * height, Dot::default());
        for part in parts {
            let draw = match (part.role, parts.len()) {
                (Role::Shade, _) => Part::shade,
                (Role::Base | Role::Part, 1) => Part::put,
                (Role::Base | Role::Part, _) => Part::lay,
            };
            for row in 0..part.cut.height {
                let start = (part.cut.y + row).wrapping_sub(area.y) * width;
                let dots = self.dots.get_mut(start + part.cut.x - area.x..);
                draw(part, dots.unwrap_or_default(), row);
            }
        }
    }

    pub(super) fn draw(&mut self, index: usize, strip: &mut Strip) {
        self.compose(index);
        let Some(figure) = self.figures.get(index) else {
            return;
        };
        let stride = figure.area.size().width;
        if stride == 0 {
            return;
        }
        if self.palette.is_finished {
            self.copy(stride, strip);
            return;
        }
        let window = self.window(figure);
        self.finisher.start(window, self.palette.void);
        let skipped = (
            figure.drawn.x - figure.area.x,
            figure.drawn.y - figure.area.y,
        );
        let drawn = figure.drawn.size();
        let lines = self.dots.chunks_exact(stride).skip(skipped.1);
        for (row, line) in lines.take(drawn.height).enumerate() {
            let dots = line.iter().skip(skipped.0).take(drawn.width);
            self.finisher
                .put(row, dots.map(|dot| (dot.value, dot.code)));
        }
        self.finisher.finish(self.palette, &self.inks, strip);
    }

    fn copy(&self, stride: usize, strip: &mut Strip) {
        for (row, line) in self.dots.chunks_exact(stride).enumerate() {
            let out = strip.row(row, stride).unwrap_or_default();
            for (out, dot) in out.iter_mut().zip(line) {
                let ink = usize::from(dot.value).checked_sub(1);
                if let Some(ink) = ink.map(|place| self.inks.get(place)) {
                    *out = ink.copied().unwrap_or_default();
                }
            }
        }
    }
}
