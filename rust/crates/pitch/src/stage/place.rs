use alloc::{borrow::ToOwned as _, string::String, vec::Vec};

use super::{
    geometry::{Point, Size},
    handle::Stage,
    nodes::{Body, Node, Prop},
};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Visibility {
    Shown,
    Hidden,
}

impl From<bool> for Visibility {
    fn from(is_shown: bool) -> Self {
        if is_shown { Self::Shown } else { Self::Hidden }
    }
}

impl Stage {
    fn put(&self, node: Node, prop: Prop, value: f64) {
        self.change(|world| world.nodes.put(node, (prop, value)));
    }

    fn edit(&self, node: Node, edit: impl FnOnce(&mut Body)) {
        self.change(|world| {
            if let Some(body) = world.nodes.edit(node) {
                edit(body);
            }
        });
    }

    fn look<T: Default>(&self, node: Node, look: impl FnOnce(&Body) -> T) -> T {
        self.read(|world| world.nodes.get(node).map_or_default(look))
    }

    pub fn set_x(&self, node: Node, x: f64) {
        self.put(node, Prop::X, x);
    }

    pub fn set_y(&self, node: Node, y: f64) {
        self.put(node, Prop::Y, y);
    }

    pub fn set_position(&self, node: Node, x: f64, y: f64) {
        self.set_x(node, x);
        self.set_y(node, y);
    }

    pub fn set_scale(&self, node: Node, scale: f64) {
        self.set_scale_xy(node, scale, scale);
    }

    pub fn set_scale_xy(&self, node: Node, x: f64, y: f64) {
        self.put(node, Prop::ScaleX, x);
        self.put(node, Prop::ScaleY, y);
    }

    pub fn set_rotation(&self, node: Node, radians: f64) {
        self.put(node, Prop::Rotation, radians);
    }

    pub fn set_angle(&self, node: Node, degrees: f64) {
        self.put(node, Prop::Angle, degrees);
    }

    pub fn set_alpha(&self, node: Node, alpha: f64) {
        self.put(node, Prop::Alpha, alpha);
    }

    pub fn set_depth(&self, node: Node, depth: f64) {
        self.change(|world| world.nodes.put_depth(node, depth));
    }

    pub fn set_visible(&self, node: Node, visibility: impl Into<Visibility>) {
        let is_visible = visibility.into() == Visibility::Shown;
        if self.is_visible(node) != is_visible {
            self.edit(node, |body| body.is_visible = is_visible);
        }
    }

    pub fn set_origin(&self, node: Node, x: f64, y: f64) {
        self.edit(node, |body| body.origin = Point::new(x, y));
    }

    pub fn set_scroll_factor(&self, node: Node, factor: f64) {
        self.edit(node, |body| body.scroll_factor = factor);
    }

    pub fn set_display_size(&self, node: Node, size: Size) {
        let own = self.size_of(node);
        if own.width > 0.0 && own.height > 0.0 {
            self.set_scale_xy(node, size.width / own.width, size.height / own.height);
        }
    }

    pub fn set_name(&self, node: Node, name: &str) {
        self.edit(node, |body| name.clone_into(&mut body.name));
    }

    pub fn add(&self, parent: Node, node: Node) {
        self.change(|world| world.nodes.add(parent, node));
    }

    #[must_use]
    pub fn position(&self, node: Node) -> Point {
        self.look(node, |body| body.at)
    }

    #[must_use]
    pub fn scale(&self, node: Node) -> Point {
        self.look(node, |body| body.scale)
    }

    #[must_use]
    pub fn rotation(&self, node: Node) -> f64 {
        self.look(node, |body| body.rotation)
    }

    #[must_use]
    pub fn alpha(&self, node: Node) -> f64 {
        self.look(node, |body| body.alpha)
    }

    #[must_use]
    pub fn depth(&self, node: Node) -> f64 {
        self.look(node, |body| body.depth)
    }

    #[must_use]
    pub fn is_visible(&self, node: Node) -> bool {
        self.look(node, |body| body.is_visible)
    }

    #[must_use]
    pub fn size_of(&self, node: Node) -> Size {
        self.look(node, Body::size)
    }

    #[must_use]
    pub fn name(&self, node: Node) -> String {
        self.look(node, |body| body.name.clone())
    }

    #[must_use]
    pub fn parent(&self, node: Node) -> Option<Node> {
        self.look(node, |body| body.parent)
    }

    #[must_use]
    pub fn children(&self, node: Node) -> Vec<Node> {
        self.look(node, |body| body.children.clone())
    }

    #[must_use]
    pub fn is_alive(&self, node: Node) -> bool {
        self.read(|world| world.nodes.get(node).is_some())
    }
}
