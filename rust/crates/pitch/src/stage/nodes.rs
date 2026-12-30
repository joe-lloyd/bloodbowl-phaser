use alloc::{boxed::Box, string::String, vec::Vec};
use core::f64::consts::PI;

use super::{
    geometry::{Matrix, Place, Point, Rect, Size},
    pen::Pen,
    shapes::Shape,
    text::Text,
    textures::TextureId,
};
use crate::{maths::wrap_angle, tasks::Task};

const DEGREE: f64 = PI / 180.0;

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub struct Node {
    slot: usize,
    age: u32,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Prop {
    X,
    Y,
    ScaleX,
    ScaleY,
    Scale,
    Rotation,
    Angle,
    Alpha,
    FillAlpha,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum HitArea {
    Whole,
    Rect(Rect),
    Diamond(Rect),
}

pub(super) struct Picture {
    pub(super) texture: TextureId,
    pub(super) frame: Option<usize>,
    pub(super) size: Size,
    pub(super) tint: u32,
    pub(super) has_tint_fill: bool,
    pub(super) is_mirrored: bool,
}

pub(super) enum Look {
    Container,
    Picture(Picture),
    Shape(Shape),
    Drawing(Pen),
    Text(Text),
}

impl Look {
    const fn size(&self) -> Size {
        match self {
            Self::Container | Self::Drawing(_) => Size::new(0.0, 0.0),
            Self::Picture(picture) => picture.size,
            Self::Shape(shape) => shape.size,
            Self::Text(text) => text.size,
        }
    }

    const fn origin(&self) -> Point {
        match self {
            Self::Picture(_) | Self::Shape(_) => Point::new(0.5, 0.5),
            Self::Container | Self::Drawing(_) | Self::Text(_) => Point::new(0.0, 0.0),
        }
    }
}

pub(super) struct Body {
    pub(super) parent: Option<Node>,
    pub(super) children: Vec<Node>,
    pub(super) at: Point,
    pub(super) scale: Point,
    pub(super) rotation: f64,
    pub(super) alpha: f64,
    pub(super) depth: f64,
    pub(super) origin: Point,
    pub(super) scroll_factor: f64,
    pub(super) is_visible: bool,
    pub(super) is_draggable: bool,
    pub(super) hit_area: Option<HitArea>,
    pub(super) name: String,
    pub(super) look: Look,
    pub(super) tasks: Vec<Task>,
    is_unsorted: bool,
}

impl Body {
    fn new(parent: Option<Node>, look: Look) -> Self {
        Self {
            parent,
            children: Vec::new(),
            at: Point::default(),
            scale: Point::new(1.0, 1.0),
            rotation: 0.0,
            alpha: 1.0,
            depth: 0.0,
            origin: look.origin(),
            scroll_factor: 1.0,
            is_visible: true,
            is_draggable: false,
            hit_area: None,
            name: String::new(),
            look,
            tasks: Vec::new(),
            is_unsorted: false,
        }
    }

    pub(super) const fn size(&self) -> Size {
        self.look.size()
    }

    pub(super) const fn anchor(&self) -> Point {
        let Size { width, height } = self.size();
        Point::new(self.origin.x * width, self.origin.y * height)
    }

    pub(super) fn matrix(&self) -> Matrix {
        Matrix::placed(&Place {
            at: self.at,
            rotation: self.rotation,
            scale: self.scale,
        })
    }

    pub(super) fn is_drawn(&self) -> bool {
        let has_size = self.scale.x.abs() > 0.0 && self.scale.y.abs() > 0.0;
        self.is_visible && self.alpha > 0.0 && has_size
    }

    fn value(&self, prop: Prop) -> f64 {
        match prop {
            Prop::X => self.at.x,
            Prop::Y => self.at.y,
            Prop::ScaleX | Prop::Scale => self.scale.x,
            Prop::ScaleY => self.scale.y,
            Prop::Rotation => self.rotation,
            Prop::Angle => self.rotation / DEGREE,
            Prop::Alpha => self.alpha,
            Prop::FillAlpha => self.fill_alpha(),
        }
    }

    fn fill_alpha(&self) -> f64 {
        match &self.look {
            Look::Shape(shape) => shape.fill.map_or(0.0, |paint| paint.alpha),
            Look::Container | Look::Picture(_) | Look::Drawing(_) | Look::Text(_) => 0.0,
        }
    }

    fn put(&mut self, prop: Prop, value: f64) {
        match prop {
            Prop::X => self.at.x = value,
            Prop::Y => self.at.y = value,
            Prop::ScaleX => self.scale.x = value,
            Prop::ScaleY => self.scale.y = value,
            Prop::Scale => self.scale = Point::new(value, value),
            Prop::Rotation => self.rotation = wrap_angle(value),
            Prop::Angle => self.rotation = wrap_angle(value * DEGREE),
            Prop::Alpha => self.alpha = value.clamp(0.0, 1.0),
            Prop::FillAlpha => self.put_fill_alpha(value),
        }
    }

    fn put_fill_alpha(&mut self, value: f64) {
        if let Look::Shape(shape) = &mut self.look
            && let Some(paint) = &mut shape.fill
        {
            paint.alpha = value;
            shape.redraw();
        }
    }
}

struct Slot {
    age: u32,
    body: Option<Box<Body>>,
}

#[derive(Default)]
pub(super) struct Nodes {
    slots: Vec<Slot>,
    free: Vec<usize>,
    unsorted: Vec<Node>,
    is_changed: bool,
}

impl Nodes {
    pub(super) fn insert(&mut self, parent: Option<Node>, look: Look) -> Node {
        let nowhere = Node {
            slot: usize::MAX,
            age: 0,
        };
        if parent.is_some_and(|parent| self.get(parent).is_none()) {
            return nowhere;
        }
        let slot = self.free.pop().unwrap_or_else(|| {
            self.slots.push(Slot { age: 0, body: None });
            self.slots.len() - 1
        });
        let Some(place) = self.slots.get_mut(slot) else {
            return nowhere;
        };
        place.age += 1;
        place.body = Some(Box::new(Body::new(parent, look)));
        let node = Node {
            slot,
            age: place.age,
        };
        self.join(node, parent);
        node
    }

    fn join(&mut self, node: Node, parent: Option<Node>) {
        if let Some(parent) = parent.and_then(|parent| self.edit(parent)) {
            parent.children.push(node);
        }
        self.sort_later(node);
    }

    fn leave(&mut self, node: Node) {
        let parent = self.get(node).and_then(|body| body.parent);
        if let Some(parent) = parent.and_then(|parent| self.edit(parent)) {
            parent.children.retain(|child| *child != node);
        }
    }

    pub(super) fn is_inside(&self, node: Node, ancestor: Node) -> bool {
        let mut above = Some(node);
        while let Some(at) = above {
            if at == ancestor {
                return true;
            }
            above = self.get(at).and_then(|body| body.parent);
        }
        false
    }

    pub(super) fn add(&mut self, parent: Node, node: Node) {
        if self.get(parent).is_none() || self.is_inside(parent, node) {
            return;
        }
        self.leave(node);
        if let Some(body) = self.edit(node) {
            body.parent = Some(parent);
            self.join(node, Some(parent));
        }
    }

    pub(super) fn remove(&mut self, node: Node) -> Vec<Body> {
        self.leave(node);
        let mut doomed = Vec::from([node]);
        let mut removed = Vec::new();
        while let Some(node) = doomed.pop() {
            let slot = self.slots.get_mut(node.slot);
            let body = slot.filter(|slot| slot.age == node.age);
            if let Some(body) = body.and_then(|slot| slot.body.take()) {
                self.free.push(node.slot);
                doomed.extend(&body.children);
                removed.push(*body);
            }
        }
        removed
    }

    pub(super) fn get(&self, node: Node) -> Option<&Body> {
        let slot = self.slots.get(node.slot)?;
        slot.body.as_deref().filter(|_| slot.age == node.age)
    }

    pub(super) fn edit(&mut self, node: Node) -> Option<&mut Body> {
        let slot = self.slots.get_mut(node.slot)?;
        let body = slot.body.as_deref_mut().filter(|_| slot.age == node.age)?;
        self.is_changed = true;
        Some(body)
    }

    pub(super) fn value(&self, node: Node, prop: Prop) -> f64 {
        self.get(node).map_or(0.0, |body| body.value(prop))
    }

    pub(super) fn put(&mut self, node: Node, change: (Prop, f64)) {
        let (prop, value) = change;
        let is_known =
            Some(value.to_bits()) == self.get(node).map(|body| body.value(prop).to_bits());
        if is_known && prop != Prop::Scale {
            return;
        }
        if let Some(body) = self.edit(node) {
            body.put(prop, value);
        }
    }

    pub(super) fn put_depth(&mut self, node: Node, depth: f64) {
        let known = self.get(node).map(|body| body.depth.to_bits());
        if known == Some(depth.to_bits()) {
            return;
        }
        if let Some(body) = self.edit(node) {
            body.depth = depth;
            self.sort_later(node);
        }
    }

    fn sort_later(&mut self, node: Node) {
        let parent = self.get(node).and_then(|body| body.parent);
        let Some((parent, body)) = parent.and_then(|parent| Some((parent, self.edit(parent)?)))
        else {
            return;
        };
        if !body.is_unsorted {
            body.is_unsorted = true;
            self.unsorted.push(parent);
        }
    }

    pub(super) fn sort(&mut self) {
        for parent in core::mem::take(&mut self.unsorted) {
            let Some(body) = self.edit(parent) else {
                continue;
            };
            body.is_unsorted = false;
            let mut children = core::mem::take(&mut body.children);
            children.sort_by(|one, other| {
                let depth = |node: Node| self.get(node).map_or(0.0, |body| body.depth);
                depth(*one).total_cmp(&depth(*other))
            });
            if let Some(body) = self.edit(parent) {
                body.children = children;
            }
        }
    }

    pub(super) const fn is_changed(&self) -> bool {
        self.is_changed
    }

    pub(super) const fn take_changed(&mut self) -> bool {
        core::mem::replace(&mut self.is_changed, false)
    }
}
