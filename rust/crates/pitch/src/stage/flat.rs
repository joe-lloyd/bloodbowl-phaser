use alloc::vec::Vec;

use super::{
    cameras::{Cameras, Eye},
    frame::{Flattening, Frame},
    geometry::{Point, Rect, Size},
    handle::Stage,
    nodes::Node,
    painter::{Scene, paint},
    textures::{Filter, Page},
};
use crate::{maths::whole, tasks::Moment};

impl Stage {
    #[must_use]
    pub fn flatten(&self, node: Node, area: Rect) -> (Page, Moment) {
        let view = Rect::new(Point::default(), Size::new(area.width, area.height));
        let mut eye = Eye::new(node, view);
        eye.is_rounding = false;
        eye.scroll = eye.matrix().apply(Point::new(area.x, area.y));
        let done = Moment::new();
        let page = self.change(|world| {
            let [width, height] =
                [area.width, area.height].map(|side| u32::try_from(whole(side)).unwrap_or(0));
            let page = world.textures.new_page((width, height), Filter::Nearest);
            world.nodes.sort();
            let mut frame = Frame::default();
            let scene = Scene {
                nodes: &world.nodes,
                textures: &world.textures,
                cameras: &Cameras::new(Vec::from([eye])),
            };
            paint(scene, &mut frame);
            world.is_forced = true;
            world.flattenings.push(Flattening {
                page,
                frame,
                done: done.clone(),
            });
            page
        });
        (page, done)
    }

    #[must_use]
    pub fn take_flattenings(&self) -> Vec<Flattening> {
        self.change(|world| core::mem::take(&mut world.flattenings))
    }
}
