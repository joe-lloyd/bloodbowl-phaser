use alloc::{borrow::ToOwned as _, string::String, vec::Vec};

use super::{
    atlas::Atlas,
    classic::ClassicLook,
    flaw::Flaw,
    ink::Colours,
    layer::{Depth, Layer},
    palette::ClassicPalette,
    reader::Reader,
    smooth::{Edges, Scale, SmoothLook},
};

const MALFORMED: Flaw = Flaw("The look is malformed");
const NO_NAMES: Flaw = Flaw("Classic art needs a palette and the names of its frames");

pub struct Job {
    edges: Edges,
    size: usize,
    scale: Scale,
    colours: Colours,
    names: Option<Vec<String>>,
    layers: usize,
    palette: Option<ClassicPalette>,
}

fn entry(job: &mut Job, reader: &mut Reader, key: &str) -> Option<()> {
    match key {
        "edges" => job.edges = Edges::read(reader.text()?)?,
        "size" => job.size = reader.number()?,
        "eighths" => job.scale = Scale::of_eighths(reader.number()?)?,
        "primary" => job.colours.primary = reader.number()?,
        "secondary" => job.colours.secondary = reader.number()?,
        "names" => job.names = Some(reader.list(|reader| reader.text().map(str::to_owned))?),
        "layers" => job.layers = reader.number()?,
        "palette" => job.palette = Some(ClassicPalette::read(reader)?),
        _ => return None,
    }
    Some(())
}

impl Job {
    pub fn read(text: &str) -> Result<Self, Flaw> {
        let mut job = Self {
            edges: Edges::Premultiplied,
            size: 0,
            scale: Scale::FULL,
            colours: Colours::default(),
            names: None,
            layers: 1,
            palette: None,
        };
        let mut reader = Reader::new(text.as_bytes());
        let read = reader.record(|reader, key| entry(&mut job, reader, key));
        read.filter(|()| reader.is_done()).ok_or(MALFORMED)?;
        Ok(job)
    }

    #[must_use]
    pub const fn depth(&self, files: usize) -> Depth {
        if self.palette.is_some() && files > 1 {
            Depth::Read
        } else {
            Depth::Left
        }
    }

    pub fn atlas<'a>(&'a self, files: &'a [Layer]) -> Result<Atlas<'a>, Flaw> {
        let (names, colours) = (self.names.as_deref(), self.colours);
        let Some(palette) = &self.palette else {
            return Atlas::smooth(&SmoothLook {
                layers: files,
                names,
                colours,
                size: self.size,
                scale: self.scale,
                edges: self.edges,
            });
        };
        let (layers, shades) = files.split_at_checked(self.layers).ok_or(NO_NAMES)?;
        Atlas::classic(&ClassicLook {
            layers,
            shades,
            names: names.ok_or(NO_NAMES)?,
            palette,
            colours,
        })
    }
}
