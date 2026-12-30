use alloc::{borrow::ToOwned as _, collections::BTreeMap, string::String, vec, vec::Vec};
use core::mem;

use super::geometry::{Point, Rect, Size};
use crate::maths::narrow;

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub struct PageId(u32);

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Filter {
    Nearest,
    Linear,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Page {
    pub id: PageId,
    pub width: u32,
    pub height: u32,
    pub filter: Filter,
}

#[derive(Clone, Debug, PartialEq)]
pub struct FrameInfo {
    pub name: String,
    pub page: usize,
    pub cut: Rect,
    pub size: Size,
    pub offset: Point,
}

impl FrameInfo {
    #[must_use]
    pub fn whole(name: &str, cut: Rect) -> Self {
        Self {
            name: name.to_owned(),
            page: 0,
            cut,
            size: Size::new(cut.width, cut.height),
            offset: Point::default(),
        }
    }
}

#[derive(Clone, Debug, PartialEq)]
pub struct TextureInfo {
    pub pages: Vec<Page>,
    pub frames: Vec<FrameInfo>,
}

impl TextureInfo {
    #[must_use]
    pub fn image(page: Page) -> Self {
        let size = Size::new(f64::from(page.width), f64::from(page.height));
        Self {
            pages: vec![page],
            frames: vec![FrameInfo::whole("", Rect::new(Point::default(), size))],
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct TextureId(usize);

pub(super) struct Cut {
    pub(super) page: PageId,
    pub(super) corners: [f32; 4],
    pub(super) info: FrameInfo,
}

#[derive(Default)]
struct Texture {
    pages: Vec<Page>,
    cuts: Vec<Cut>,
    names: BTreeMap<String, usize>,
}

#[derive(Default)]
pub(super) struct Textures {
    list: Vec<Texture>,
    keys: BTreeMap<String, TextureId>,
    pages: u32,
    released: Vec<PageId>,
}

fn cut_from(pages: &[Page], info: FrameInfo) -> Option<Cut> {
    let page = pages.get(info.page)?;
    let (width, height) = (f64::from(page.width), f64::from(page.height));
    let corners = [
        info.cut.x / width,
        info.cut.y / height,
        info.cut.right() / width,
        info.cut.bottom() / height,
    ];
    Some(Cut {
        page: page.id,
        corners: corners.map(narrow),
        info,
    })
}

impl Texture {
    fn show(&mut self, cut: Cut) {
        let known = self.names.get(&cut.info.name).copied();
        if let Some(old) = known.and_then(|index| self.cuts.get_mut(index)) {
            *old = cut;
        } else {
            self.names.insert(cut.info.name.clone(), self.cuts.len());
            self.cuts.push(cut);
        }
    }
}

impl Textures {
    pub(super) const fn new_page(&mut self, size: (u32, u32), filter: Filter) -> Page {
        self.pages += 1;
        Page {
            id: PageId(self.pages),
            width: size.0,
            height: size.1,
            filter,
        }
    }

    pub(super) fn add(&mut self, key: &str, info: TextureInfo) -> TextureId {
        let id = self.find(key).unwrap_or(TextureId(self.list.len()));
        self.list
            .resize_with(self.list.len().max(id.0 + 1), Texture::default);
        self.keys.insert(key.to_owned(), id);
        let Some(texture) = self.list.get_mut(id.0) else {
            return id;
        };
        let old = mem::replace(&mut texture.pages, info.pages);
        for frame in info.frames {
            if let Some(cut) = cut_from(&texture.pages, frame) {
                texture.show(cut);
            }
        }
        let is_gone = |page: &Page| !texture.pages.iter().any(|kept| kept.id == page.id);
        self.released
            .extend(old.iter().filter(|page| is_gone(page)).map(|page| page.id));
        id
    }

    pub(super) fn remove(&mut self, id: TextureId) {
        self.keys.retain(|_, known| *known != id);
        if let Some(texture) = self.list.get_mut(id.0) {
            self.released
                .extend(texture.pages.iter().map(|page| page.id));
            *texture = Texture::default();
        }
    }

    pub(super) fn release(&mut self, page: PageId) {
        self.released.push(page);
    }

    pub(super) fn take_released(&mut self) -> Vec<PageId> {
        mem::take(&mut self.released)
    }

    pub(super) fn find(&self, key: &str) -> Option<TextureId> {
        self.keys.get(key).copied()
    }

    pub(super) fn frame(&self, id: TextureId, name: &str) -> Option<usize> {
        self.list.get(id.0)?.names.get(name).copied()
    }

    pub(super) fn cut(&self, id: TextureId, frame: usize) -> Option<&Cut> {
        self.list.get(id.0)?.cuts.get(frame)
    }
}
