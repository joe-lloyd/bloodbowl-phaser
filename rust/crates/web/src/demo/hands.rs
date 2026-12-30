use std::{
    cell::{Cell, RefCell},
    rc::Rc,
};

use pitch::stage::{
    Camera, Contact, ContactKind, Ease, Glide, Node, Point, PointerInput, Prop, Rect, Size, Stage,
    Tween,
};

use super::motion::Player;

const LOUPE: f64 = 220.0;
const LOUPE_ZOOM: f64 = 1.9;
const ZOOM_PER_PIXEL: f64 = 0.001;
const ZOOMS: (f64, f64) = (0.25, 4.0);
const HELD_ALPHA: f64 = 0.55;

pub(super) struct Hands {
    pub(super) stage: Stage,
    pub(super) players: Vec<Rc<Player>>,
    pub(super) held: Cell<Option<Node>>,
    pub(super) loupe: RefCell<Option<Camera>>,
}

impl Hands {
    pub(super) fn take(&self, input: &PointerInput) {
        for contact in self.stage.pointer(input) {
            self.answer(&contact);
        }
    }

    fn answer(&self, contact: &Contact) {
        let at = contact.pointer.at;
        match (contact.kind, contact.node) {
            (ContactKind::DragStart, Some(node)) => self.pick_up(node, at),
            (ContactKind::Drag(to), Some(node)) => {
                self.stage.set_position(node, to.x, to.y);
                self.aim_loupe(to, at);
            }
            (ContactKind::DragEnd, Some(node)) => self.put_down(node),
            (ContactKind::Over, Some(node)) => self.point_at(node, 1.12),
            (ContactKind::Out, Some(node)) => self.point_at(node, 1.0),
            (ContactKind::Move, None) if contact.pointer.is_down && self.held.get().is_none() => {
                self.pan(contact.pointer.previous, at);
            }
            (ContactKind::Wheel(turn), None) => self.zoom(at, turn.y),
            (ContactKind::Up, None) if self.stage.hit_test(at).is_none() => self.held.set(None),
            _ => {}
        }
    }

    fn sprite_of(&self, node: Node) -> Option<Node> {
        let mut players = self.players.iter();
        players
            .find(|player| player.node == node)
            .map(|player| player.sprite)
    }

    fn point_at(&self, node: Node, scale: f64) {
        self.stage.kill_tweens_of(node);
        let grow = Tween::of(node).to(Prop::Scale, scale);
        self.stage.tween(grow.duration(120.0).ease(Ease::SineOut));
    }

    fn pick_up(&self, node: Node, at: Point) {
        self.held.set(Some(node));
        self.stage.kill_tweens_of(node);
        if let Some(sprite) = self.sprite_of(node) {
            self.stage.set_alpha(sprite, HELD_ALPHA);
        }
        self.aim_loupe(self.stage.position(node), at);
    }

    fn put_down(&self, node: Node) {
        self.held.set(None);
        if let Some(sprite) = self.sprite_of(node) {
            self.stage.set_alpha(sprite, 1.0);
        }
        if let Some(loupe) = self.loupe.borrow_mut().take() {
            loupe.remove();
        }
    }

    fn aim_loupe(&self, world: Point, finger: Point) {
        let mut slot = self.loupe.borrow_mut();
        let size = Size::new(LOUPE, LOUPE);
        let left = (finger.x - LOUPE / 2.0).clamp(0.0, (self.stage.size().width - LOUPE).max(0.0));
        let above = finger.y - LOUPE * 1.5;
        let top = if above >= 0.0 {
            above
        } else {
            finger.y + LOUPE / 2.0
        };
        let view = Rect::new(Point::new(left, top), size);
        let loupe = slot.get_or_insert_with(|| {
            let loupe = self.stage.add_camera(view);
            loupe.set_background(0x0008_090b);
            loupe
        });
        loupe.set_view(view);
        loupe.set_zoom(self.stage.camera().zoom() * LOUPE_ZOOM);
        loupe.centre_on(world);
    }

    fn pan(&self, from: Point, to: Point) {
        let camera = self.stage.camera();
        camera.stop_pan();
        camera.stop_follow();
        let (scroll, zoom) = (camera.scroll(), camera.zoom());
        camera.set_scroll(Point::new(
            scroll.x - (to.x - from.x) / zoom,
            scroll.y - (to.y - from.y) / zoom,
        ));
    }

    fn zoom(&self, at: Point, turn: f64) {
        let camera = self.stage.camera();
        camera.stop_zoom();
        let (scroll, zoom, view) = (camera.scroll(), camera.zoom(), camera.view());
        let next = (zoom * (1.0 - turn * ZOOM_PER_PIXEL).max(0.5)).clamp(ZOOMS.0, ZOOMS.1);
        let shift = 1.0 / zoom - 1.0 / next;
        camera.set_scroll(Point::new(
            scroll.x + (at.x - view.x - view.width / 2.0) * shift,
            scroll.y + (at.y - view.y - view.height / 2.0) * shift,
        ));
        camera.set_zoom(next);
    }
}

pub(super) fn open_on(stage: &Stage, middle: Point) {
    let camera = stage.camera();
    let view = stage.size();
    let zoom = (view.width / 1650.0).min(view.height / 950.0);
    let room = Size::new(2600.0, 1700.0);
    let corner = Point::new(middle.x - room.width / 2.0, middle.y - room.height / 2.0);
    camera.set_rounding(true);
    camera.set_background(0x0014_1a17);
    camera.set_bounds(Rect::new(corner, room));
    camera.set_zoom(zoom * 0.72);
    camera.centre_on(middle);
    camera.zoom_to(
        zoom,
        Glide {
            duration: 1250.0,
            ease: Ease::CubicInOut,
        },
    );
}
