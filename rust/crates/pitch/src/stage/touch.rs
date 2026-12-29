use alloc::vec::Vec;

use super::{
    fingers::{Contact, Field, PointerInput},
    geometry::Point,
    handle::{Stage, World},
    nodes::{HitArea, Node},
};

impl Stage {
    fn touch(&self, node: Node, area: Option<HitArea>, is_draggable: Draggable) {
        self.change(|world| {
            if let Some(body) = world.nodes.edit(node) {
                body.hit_area = area;
                body.is_draggable = is_draggable == Draggable::Yes;
            }
        });
    }

    pub fn set_hit_area(&self, node: Node, area: HitArea) {
        self.touch(node, Some(area), Draggable::No);
    }

    pub fn set_draggable(&self, node: Node, area: HitArea) {
        self.touch(node, Some(area), Draggable::Yes);
    }

    pub fn clear_hit_area(&self, node: Node) {
        self.touch(node, None, Draggable::No);
    }

    #[must_use]
    pub fn is_draggable(&self, node: Node) -> bool {
        self.read(|world| world.nodes.get(node).is_some_and(|body| body.is_draggable))
    }

    #[must_use]
    pub fn hit_test(&self, at: Point) -> Option<Node> {
        self.change(|world| {
            world.nodes.sort();
            let World { nodes, cameras, .. } = world;
            Field { nodes, cameras }.hit(at)
        })
    }

    #[must_use]
    pub fn pointer(&self, input: &PointerInput) -> Vec<Contact> {
        self.change(|world| {
            world.nodes.sort();
            let World {
                nodes,
                cameras,
                fingers,
                ..
            } = world;
            fingers.press(input, Field { nodes, cameras })
        })
    }
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum Draggable {
    Yes,
    No,
}
