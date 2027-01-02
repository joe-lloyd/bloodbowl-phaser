use alloc::{boxed::Box, format, rc::Rc, string::String, vec, vec::Vec};
use core::{
    cell::{Cell, RefCell},
    future::poll_fn,
    mem,
    pin::Pin,
    task::Poll,
};

use super::{
    paint::{Atlas, Colours, Depth, Edges, Flaw, Job, Layer, Piece, Scale, SmoothLook},
    palettes::classic_palette,
    scale::{Load, texture_scale},
    stand::Lying,
};
use crate::{
    maths::whole,
    show::{Device, Files, Kit, Missing, PaintJob, Painted},
    stage::{Filter, FrameInfo, Point, Rect, Size, Stage, TextureInfo},
};

const SPRITES: &str = "/sprites/bloodbowl";
const TRIES: u32 = 3;
const RETRY_MS: f64 = 4000.0;
const BYTES: usize = 4;

#[derive(Clone, Debug)]
pub struct Sheet {
    pub key: String,
    pub model: String,
    pub body: String,
    pub layers: Vec<String>,
    pub shades: Vec<String>,
    pub kit: Kit,
    pub frame: f64,
    pub density: f64,
    pub names: Vec<String>,
    pub stunts: Vec<&'static str>,
}

pub(super) struct Easel {
    stage: Stage,
    files: Rc<dyn Files>,
    device: Cell<Device>,
    worn: RefCell<Vec<(Rc<Sheet>, Scale)>>,
}

type Work<'a, T> = Pin<Box<dyn Future<Output = T> + 'a>>;

enum Slot<'a, T> {
    Open(Work<'a, T>),
    Done(T),
    Taken,
}

fn together<'a, T: Unpin + 'a>(
    work: impl Iterator<Item = impl Future<Output = T> + 'a>,
) -> impl Future<Output = Vec<T>> {
    let mut slots: Vec<Slot<T>> = work.map(|work| Slot::Open(Box::pin(work))).collect();
    poll_fn(move |context| {
        for slot in &mut slots {
            if let Slot::Open(work) = slot
                && let Poll::Ready(value) = work.as_mut().poll(context)
            {
                *slot = Slot::Done(value);
            }
        }
        if slots.iter().any(|slot| matches!(slot, Slot::Open(_))) {
            return Poll::Pending;
        }
        let done = slots
            .iter_mut()
            .filter_map(|slot| match mem::replace(slot, Slot::Taken) {
                Slot::Done(value) => Some(value),
                Slot::Open(_) | Slot::Taken => None,
            });
        Poll::Ready(done.collect())
    })
}

fn missing(flaw: Flaw) -> Missing {
    let Flaw(_) = flaw;
    Missing
}

impl Sheet {
    fn path(&self, layer: &str) -> String {
        let Self { model, body, .. } = self;
        format!("{SPRITES}/{model}/layered/{body}/{layer}.layer")
    }

    fn size(&self) -> usize {
        usize::try_from(whole(self.frame)).unwrap_or(0)
    }

    const fn colours(&self) -> Colours {
        Colours {
            primary: self.kit.primary,
            secondary: self.kit.secondary,
        }
    }

    fn moves(&self, device: Device) -> Vec<&'static str> {
        if device.has_reduced_motion {
            return Vec::new();
        }
        let stunts = self.stunts.iter().copied();
        ["dodge"].into_iter().chain(stunts).collect()
    }

    fn smooth_job(&self, scale: Scale, moves: &[&str]) -> PaintJob {
        let Kit { primary, secondary } = self.kit;
        let (size, eighths) = (self.size(), scale.eighths());
        PaintJob {
            look: format!(
                r#"{{"size":{size},"eighths":{eighths},"primary":{primary},"secondary":{secondary}}}"#
            ),
            files: vec![self.path("base")],
            extras: moves.iter().map(|moves| self.path(moves)).collect(),
        }
    }

    fn classic_job(&self, palette: &str) -> PaintJob {
        let Kit { primary, secondary } = self.kit;
        let (layers, names) = (self.layers.len(), self.names.join(r#"",""#));
        let files = self.layers.iter().chain(&self.shades);
        PaintJob {
            look: format!(
                r#"{{"layers":{layers},"primary":{primary},"secondary":{secondary},"names":["{names}"],"palette":{palette}}}"#
            ),
            files: files.map(|layer| self.path(layer)).collect(),
            extras: Vec::new(),
        }
    }

    fn texture(&self, painted: Painted, scale: Scale) -> TextureInfo {
        let size = self.frame * scale.share();
        let rects = painted.rects.as_chunks().0.iter();
        let frames = painted.names.split('\n').zip(rects);
        TextureInfo {
            pages: painted.pages,
            frames: frames
                .map(|(name, rect)| frame_of(name, size, *rect))
                .collect(),
        }
    }
}

fn frame_of(name: &str, size: f64, rect: [i32; 7]) -> FrameInfo {
    let [page, numbers @ ..] = rect;
    let [x, y, width, height, left, top] = numbers.map(f64::from);
    FrameInfo {
        name: name.into(),
        page: usize::try_from(page).unwrap_or(0),
        cut: Rect::new(Point::new(x, y), Size::new(width, height)),
        size: Size::new(size, size),
        offset: Point::new(left, top),
    }
}

fn pixels_of(atlas: &mut Atlas, page: usize, height: usize) -> Vec<u8> {
    let stride = atlas.width * BYTES;
    let mut pixels = vec![0; stride * height];
    atlas.paint(page, |row, strip| {
        let start = row * stride;
        if let Some(out) = pixels.get_mut(start..start + strip.len()) {
            out.copy_from_slice(strip);
        }
    });
    pixels
}

impl Easel {
    pub(super) fn new(stage: &Stage, files: Rc<dyn Files>) -> Rc<Self> {
        let easel = Rc::new(Self {
            stage: stage.clone(),
            files,
            device: Cell::default(),
            worn: RefCell::default(),
        });
        stage.spawn(Rc::clone(&easel).paint_what_was_lost());
        easel
    }

    pub(super) async fn sheets(self: &Rc<Self>, wanted: Vec<Sheet>, device: Device) {
        self.device.set(device);
        let mut sheets: Vec<Rc<Sheet>> = Vec::new();
        for sheet in wanted {
            let is_known = sheets.iter().any(|known| known.key == sheet.key);
            if !is_known && self.stage.texture(&sheet.key).is_none() {
                sheets.push(Rc::new(sheet));
            }
        }
        let stands = self.stands_of(&sheets).await;
        let scale = self.scale_for(&sheets, &stands);
        let worn = sheets.iter().map(|sheet| (Rc::clone(sheet), scale));
        self.worn.borrow_mut().extend(worn);
        let pairs = sheets.into_iter().zip(stands);
        together(pairs.map(|(sheet, stand)| self.open(sheet, stand, scale))).await;
    }

    async fn paint_what_was_lost(self: Rc<Self>) -> ! {
        let mut restored = self.files.restored();
        loop {
            restored.await;
            restored = self.files.restored();
            let worn = self.worn.borrow().clone();
            let again = worn.into_iter();
            together(again.map(|(sheet, scale)| self.open_again(sheet, scale))).await;
        }
    }

    async fn open_again(self: &Rc<Self>, sheet: Rc<Sheet>, scale: Scale) {
        let stand = self.stand_of(&sheet).await;
        self.open(sheet, stand, scale).await;
    }

    async fn stands_of(&self, sheets: &[Rc<Sheet>]) -> Vec<Option<Layer>> {
        together(sheets.iter().map(|sheet| self.stand_of(sheet))).await
    }

    async fn open(self: &Rc<Self>, sheet: Rc<Sheet>, stand: Option<Layer>, scale: Scale) {
        let is_standing = match stand {
            Some(stand) => self.show_stand(&sheet, &stand, scale).await.is_ok(),
            None => false,
        };
        let easel = Rc::clone(self);
        let filling = async move { easel.fill_with_retries(&sheet, scale).await };
        if is_standing {
            self.stage.spawn(filling);
        } else {
            filling.await;
        }
    }

    async fn stand_of(&self, sheet: &Sheet) -> Option<Layer> {
        if classic_palette(&sheet.model).is_some() {
            return None;
        }
        let packed = self.files.bytes(&sheet.path("stand")).await.ok()?;
        Layer::open(&packed, Depth::Left).ok()
    }

    fn scale_for(&self, sheets: &[Rc<Sheet>], stands: &[Option<Layer>]) -> Scale {
        let densities = sheets.iter().map(|sheet| sheet.density);
        let pixels = stands.iter().flatten().filter_map(Layer::match_pixels);
        let load = Load {
            density: densities.fold(1.0, f64::max),
            pixels: pixels.map(f64::from).sum(),
        };
        texture_scale(self.device.get(), load)
    }

    fn upload(&self, atlas: &mut Atlas) -> Painted {
        let heights = atlas.heights.clone();
        let (mut pages, mut shown) = (Vec::new(), Vec::new());
        for (index, height) in heights.into_iter().enumerate() {
            let rgba = pixels_of(atlas, index, height);
            let [width, height] =
                [atlas.width, height].map(|side| u32::try_from(side).unwrap_or(0));
            let page = self.stage.new_page((width, height), Filter::Linear);
            shown.push(self.files.pixels(page, &rgba));
            pages.push(page);
        }
        let names: Vec<&str> = atlas.pieces.iter().map(|piece| piece.name).collect();
        let rects = atlas.pieces.iter().flat_map(Piece::numbers);
        Painted {
            pages,
            shown,
            names: names.join("\n"),
            rects: rects.collect(),
        }
    }

    async fn show_stand(&self, sheet: &Sheet, stand: &Layer, scale: Scale) -> Result<(), Missing> {
        let lying = Lying::among(&sheet.names).ok_or(Missing)?;
        let mut atlas = Atlas::smooth(&SmoothLook {
            layers: core::slice::from_ref(stand),
            names: None,
            colours: sheet.colours(),
            size: sheet.size(),
            scale,
            edges: Edges::Premultiplied,
        })
        .map_err(missing)?;
        let mut painted = self.upload(&mut atlas);
        let mut rects = Vec::new();
        let mut names = Vec::new();
        for name in &sheet.names {
            let stand = lying.stand_frame_for(name);
            if let Some(piece) = atlas.pieces.iter().find(|piece| piece.name == stand) {
                rects.extend(piece.numbers());
                names.push(name.as_str());
            }
        }
        (painted.names, painted.rects) = (names.join("\n"), rects);
        self.put_on(sheet, painted, scale).await;
        Ok(())
    }

    async fn put_on(&self, sheet: &Sheet, mut painted: Painted, scale: Scale) {
        for shown in mem::take(&mut painted.shown) {
            shown.await;
        }
        let info = sheet.texture(painted, scale);
        self.stage.add_texture(&sheet.key, info);
    }

    async fn fill_with_retries(&self, sheet: &Sheet, scale: Scale) {
        for left in (0..TRIES).rev() {
            if self.fill(sheet, scale).await.is_ok() {
                return;
            }
            if left > 0 {
                self.stage.wait(RETRY_MS).await;
            }
        }
    }

    async fn fill(&self, sheet: &Sheet, scale: Scale) -> Result<(), Missing> {
        let moves = sheet.moves(self.device.get());
        let (job, scale) = match classic_palette(&sheet.model) {
            Some(palette) => (sheet.classic_job(palette), Scale::FULL),
            None => (sheet.smooth_job(scale, &moves), scale),
        };
        let painted = if let Some(worker) = self.files.paint(&job)
            && let Ok(painted) = worker.await
        {
            painted
        } else {
            self.paint_here(&job).await?
        };
        self.put_on(sheet, painted, scale).await;
        Ok(())
    }

    async fn paint_here(&self, job: &PaintJob) -> Result<Painted, Missing> {
        let read = |path: &String| self.files.bytes(path);
        let files = together(job.files.iter().map(read)).await;
        let extras = together(job.extras.iter().map(read)).await;
        let mut packed = files.into_iter().collect::<Result<Vec<_>, Missing>>()?;
        packed.extend(extras.into_iter().flatten());
        let look = Job::read(&job.look).map_err(missing)?;
        let depth = look.depth(packed.len());
        let layers = packed.into_iter().map(|file| Layer::open(&file, depth));
        let layers = layers.collect::<Result<Vec<_>, Flaw>>().map_err(missing)?;
        let mut atlas = look.atlas(&layers).map_err(missing)?;
        Ok(self.upload(&mut atlas))
    }
}

#[cfg(test)]
mod tests;
