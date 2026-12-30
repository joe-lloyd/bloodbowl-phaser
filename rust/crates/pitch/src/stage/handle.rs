use alloc::{rc::Rc, vec, vec::Vec};
use core::{cell::RefCell, mem};

use super::{
    cameras::{Cameras, Eye},
    fingers::Fingers,
    frame::{Flattening, Frame},
    geometry::{Point, Rect, Size},
    nodes::{Look, Node, Nodes},
    painter::{Scene, paint},
    text::{Fonts, TextRequest},
    textures::Textures,
    timers::Timers,
    tween::Timeline,
};
use crate::tasks::Tasks;

pub(super) struct World {
    pub(super) nodes: Nodes,
    pub(super) textures: Textures,
    pub(super) cameras: Cameras,
    pub(super) timeline: Timeline,
    pub(super) timers: Timers,
    pub(super) fingers: Fingers,
    pub(super) fonts: Rc<dyn Fonts>,
    pub(super) texts: Vec<TextRequest>,
    pub(super) flattenings: Vec<Flattening>,
    pub(super) roots: [Node; 2],
    pub(super) size: Size,
    pub(super) now: f64,
    pub(super) speed: f64,
    pub(super) is_forced: bool,
    drawn: Rc<Frame>,
    spare: Rc<Frame>,
}

impl World {
    fn is_resting(&self) -> bool {
        let is_paused = self.speed == 0.0;
        let is_playing = !self.timers.is_resting() || !self.timeline.is_resting();
        let is_waiting = self.is_forced || !self.texts.is_empty() || self.nodes.is_changed();
        !is_waiting && (is_paused || !is_playing) && self.cameras.is_resting()
    }

    pub(super) fn frame(&mut self) -> Option<Rc<Frame>> {
        self.cameras.settle(&self.nodes);
        let is_forced = mem::replace(&mut self.is_forced, false);
        let has_moved = self.nodes.take_changed() | self.cameras.take_changed();
        if !has_moved && !is_forced {
            return None;
        }
        self.nodes.sort();
        let scene = Scene {
            nodes: &self.nodes,
            textures: &self.textures,
            cameras: &self.cameras,
        };
        paint(scene, Rc::make_mut(&mut self.spare));
        if self.spare == self.drawn && !is_forced {
            return None;
        }
        mem::swap(&mut self.spare, &mut self.drawn);
        Some(Rc::clone(&self.drawn))
    }
}

#[derive(Clone)]
pub struct Stage {
    cell: Rc<RefCell<World>>,
    pub(super) tasks: Tasks,
}

impl Stage {
    #[must_use]
    pub fn new(fonts: Rc<dyn Fonts>, size: Size) -> Self {
        let mut nodes = Nodes::default();
        let roots = [(); 2].map(|()| nodes.insert(None, Look::Container));
        let view = Rect::new(Point::default(), size);
        let eyes = roots.iter().map(|root| Eye::new(*root, view)).collect();
        let world = World {
            nodes,
            textures: Textures::default(),
            cameras: Cameras::new(eyes),
            timeline: Timeline::default(),
            timers: Timers::default(),
            fingers: Fingers::default(),
            fonts,
            texts: vec![],
            flattenings: vec![],
            roots,
            size,
            now: 0.0,
            speed: 1.0,
            is_forced: true,
            drawn: Rc::default(),
            spare: Rc::default(),
        };
        Self {
            cell: Rc::new(RefCell::new(world)),
            tasks: Tasks::default(),
        }
    }

    pub(super) fn read<T>(&self, look: impl FnOnce(&World) -> T) -> T {
        look(&self.cell.borrow())
    }

    pub(super) fn change<T>(&self, work: impl FnOnce(&mut World) -> T) -> T {
        work(&mut self.cell.borrow_mut())
    }

    #[must_use]
    pub fn world(&self) -> Node {
        let [world, _] = self.read(|world| world.roots);
        world
    }

    #[must_use]
    pub fn screen(&self) -> Node {
        let [_, screen] = self.read(|world| world.roots);
        screen
    }

    #[must_use]
    pub fn size(&self) -> Size {
        self.read(|world| world.size)
    }

    pub fn resize(&self, size: Size) {
        self.change(|world| {
            world.cameras.resize(world.size, size);
            world.size = size;
            world.is_forced = true;
        });
    }

    #[must_use]
    pub fn is_resting(&self) -> bool {
        self.tasks.is_resting() && self.read(World::is_resting)
    }

    pub fn redraw(&self) {
        self.change(|world| world.is_forced = true);
    }

    #[must_use]
    pub fn frame(&self) -> Option<Rc<Frame>> {
        self.change(World::frame)
    }
}
