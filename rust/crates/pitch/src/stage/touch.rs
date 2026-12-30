use alloc::vec::Vec;

use super::{
    fingers::{Contact, Field, PointerInput},
    geometry::Point,
    handle::{Stage, World},
    nodes::{HitArea, Node},
};

impl Stage {
    pub fn set_hit_area(&self, node: Node, area: HitArea) {
        self.change(|world| {
            if let Some(body) = world.nodes.edit(node) {
                body.hit_area = Some(area);
            }
        });
    }

    pub fn set_draggable(&self, node: Node) {
        self.change(|world| {
            if let Some(body) = world.nodes.edit(node) {
                body.is_draggable = true;
            }
        });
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
