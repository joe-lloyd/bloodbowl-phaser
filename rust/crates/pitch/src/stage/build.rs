use alloc::{borrow::ToOwned as _, vec::Vec};
use core::mem;

use super::{
    colour::{Paint, Stroke},
    geometry::{Point, Size},
    handle::{Stage, World},
    nodes::{Look, Node, Picture},
    pen::Pen,
    shapes::{Shape, Star},
    text::{Text, TextRequest, TextStyle, layout},
    textures::{Filter, FrameInfo, Page, PageId, TextureId, TextureInfo},
};

const WHITE: u32 = 0x00ff_ffff;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Flip {
    AsDrawn,
    Mirrored,
}

fn edit_shape(world: &mut World, node: Node, edit: impl FnOnce(&mut Shape)) {
    if let Some(body) = world.nodes.edit(node)
        && let Look::Shape(shape) = &mut body.look
    {
        edit(shape);
        shape.redraw();
    }
}

fn edit_picture(world: &mut World, node: Node, edit: impl FnOnce(&mut Picture)) {
    if let Some(body) = world.nodes.edit(node)
        && let Look::Picture(picture) = &mut body.look
    {
        edit(picture);
    }
}

fn show_frame(world: &mut World, node: Node, look: (TextureId, &str)) {
    let (texture, name) = look;
    let frame = world.textures.frame(texture, name);
    let cut = frame.and_then(|frame| world.textures.cut(texture, frame));
    let Some(size) = cut.map(|cut| cut.info.size) else {
        return;
    };
    let is_shown = matches!(
        world.nodes.get(node).map(|body| &body.look),
        Some(Look::Picture(picture)) if (picture.texture, picture.frame) == (texture, frame)
    );
    if !is_shown {
        edit_picture(world, node, |picture| {
            picture.texture = texture;
            picture.frame = frame;
            picture.size = size;
        });
    }
}

impl Stage {
    fn insert(&self, parent: Node, look: Look) -> Node {
        self.change(|world| world.nodes.insert(Some(parent), look))
    }

    #[must_use]
    pub fn container(&self, parent: Node) -> Node {
        self.insert(parent, Look::Container)
    }

    #[must_use]
    pub fn ellipse(&self, parent: Node, size: Size) -> Node {
        self.insert(parent, Look::Shape(Shape::ellipse(size)))
    }

    #[must_use]
    pub fn circle(&self, parent: Node, radius: f64) -> Node {
        self.insert(parent, Look::Shape(Shape::circle(radius)))
    }

    #[must_use]
    pub fn rectangle(&self, parent: Node, size: Size) -> Node {
        self.insert(parent, Look::Shape(Shape::rectangle(size)))
    }

    #[must_use]
    pub fn polygon(&self, parent: Node, points: &[Point]) -> Node {
        self.insert(parent, Look::Shape(Shape::polygon(points)))
    }

    #[must_use]
    pub fn star(&self, parent: Node, star: Star) -> Node {
        self.insert(parent, Look::Shape(Shape::star(star)))
    }

    pub fn set_fill_style(&self, node: Node, color: u32, alpha: f64) {
        self.change(|world| {
            edit_shape(world, node, |shape| {
                shape.fill = Some(Paint::new(color, alpha));
            });
        });
    }

    pub fn set_stroke_style(&self, node: Node, stroke: Stroke) {
        self.change(|world| {
            edit_shape(world, node, |shape| shape.stroke = Some(stroke));
        });
    }

    #[must_use]
    pub fn graphics(&self, parent: Node) -> Node {
        self.insert(parent, Look::Drawing(Pen::default()))
    }

    pub fn draw(&self, node: Node, work: impl FnOnce(&mut Pen)) {
        let pen = self.change(|world| match &mut world.nodes.edit(node)?.look {
            Look::Drawing(pen) => Some(mem::take(pen)),
            Look::Container | Look::Picture(_) | Look::Shape(_) | Look::Text(_) => None,
        });
        let Some(mut pen) = pen else {
            return;
        };
        work(&mut pen);
        self.change(|world| {
            if let Some(body) = world.nodes.edit(node) {
                body.look = Look::Drawing(pen);
            }
        });
    }

    #[must_use]
    pub fn new_page(&self, size: (u32, u32), filter: Filter) -> Page {
        self.change(|world| world.textures.new_page(size, filter))
    }

    #[expect(
        clippy::must_use_candidate,
        reason = "New pages for a known key need no id"
    )]
    pub fn add_texture(&self, key: &str, info: TextureInfo) -> TextureId {
        self.change(|world| {
            world.is_forced = true;
            world.textures.add(key, info)
        })
    }

    pub fn remove_texture(&self, texture: TextureId) {
        self.change(|world| {
            world.is_forced = true;
            world.textures.remove(texture);
        });
    }

    #[must_use]
    pub fn texture(&self, key: &str) -> Option<TextureId> {
        self.read(|world| world.textures.find(key))
    }

    #[must_use]
    pub fn frame_info(&self, texture: TextureId, name: &str) -> Option<FrameInfo> {
        self.read(|world| {
            let frame = world.textures.frame(texture, name)?;
            Some(world.textures.cut(texture, frame)?.info.clone())
        })
    }

    #[must_use]
    pub fn take_released_pages(&self) -> Vec<PageId> {
        self.change(|world| world.textures.take_released())
    }

    #[must_use]
    pub fn sprite(&self, parent: Node, texture: TextureId, frame: &str) -> Node {
        self.change(|world| {
            let picture = Picture {
                texture,
                frame: None,
                size: Size::default(),
                tint: WHITE,
                has_tint_fill: false,
                is_mirrored: false,
            };
            let node = world.nodes.insert(Some(parent), Look::Picture(picture));
            show_frame(world, node, (texture, frame));
            node
        })
    }

    #[must_use]
    pub fn image(&self, parent: Node, texture: TextureId) -> Node {
        self.sprite(parent, texture, "")
    }

    pub fn set_frame(&self, node: Node, frame: &str) {
        self.change(|world| {
            let look = world.nodes.get(node).map(|body| &body.look);
            if let Some(Look::Picture(picture)) = look {
                show_frame(world, node, (picture.texture, frame));
            }
        });
    }

    pub fn set_texture(&self, node: Node, texture: TextureId, frame: &str) {
        self.change(|world| show_frame(world, node, (texture, frame)));
    }

    fn edit_picture(&self, node: Node, edit: impl FnOnce(&mut Picture)) {
        self.change(|world| edit_picture(world, node, edit));
    }

    fn tint(&self, node: Node, (color, has_tint_fill): (u32, bool)) {
        self.edit_picture(node, |picture| {
            picture.tint = color;
            picture.has_tint_fill = has_tint_fill;
        });
    }

    pub fn set_tint(&self, node: Node, color: u32) {
        self.tint(node, (color, false));
    }

    pub fn set_tint_fill(&self, node: Node, color: u32) {
        self.tint(node, (color, true));
    }

    pub fn set_flip_x(&self, node: Node, flip: Flip) {
        self.edit_picture(node, |picture| picture.is_mirrored = flip == Flip::Mirrored);
    }

    #[must_use]
    pub fn text(&self, parent: Node, text: &str, style: &TextStyle) -> Node {
        let look = Look::Text(self.typeset(text, style));
        self.insert(parent, look)
    }

    pub fn set_text(&self, node: Node, text: &str) {
        let style = self.read(|world| match &world.nodes.get(node)?.look {
            Look::Text(text) => Some(text.style.clone()),
            Look::Container | Look::Picture(_) | Look::Shape(_) | Look::Drawing(_) => None,
        });
        let Some(style) = style else {
            return;
        };
        let look = Look::Text(self.typeset(text, &style));
        self.change(|world| {
            if let Some(body) = world.nodes.edit(node) {
                let old = mem::replace(&mut body.look, look);
                release_text(world, &old);
            }
        });
    }

    fn typeset(&self, text: &str, style: &TextStyle) -> Text {
        let fonts = self.read(|world| world.fonts.clone());
        let plan = layout(fonts.as_ref(), style, text);
        self.change(|world| {
            let page = world.textures.new_page(plan.pixels, Filter::Nearest);
            world.texts.push(TextRequest {
                page,
                style: style.to_owned(),
                lines: plan.lines,
            });
            Text {
                style: style.to_owned(),
                page,
                size: plan.size,
            }
        })
    }

    #[must_use]
    pub fn take_text_requests(&self) -> Vec<TextRequest> {
        self.change(|world| mem::take(&mut world.texts))
    }

    pub fn destroy(&self, node: Node) {
        let removed = self.change(|world| {
            let removed = world.nodes.remove(node);
            for body in &removed {
                release_text(world, &body.look);
            }
            removed
        });
        for task in removed.iter().flat_map(|body| &body.tasks) {
            task.cancel();
        }
    }
}

fn release_text(world: &mut World, look: &Look) {
    if let Look::Text(text) = look {
        world.textures.release(text.page.id);
    }
}
