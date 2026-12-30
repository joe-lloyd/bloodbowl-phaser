use alloc::vec::Vec;
use core::mem;

use super::{
    colour::Paint,
    ease::Ease,
    geometry::{Matrix, Place, Point, Rect, Size},
    nodes::{Node, Nodes, Prop},
    playing::Playing,
};
use crate::maths::{floor, lerp, narrow};

pub(super) const WORLD: usize = 0;
pub(super) const SCREEN: usize = 1;
const FRAME_MS: f64 = 1000.0 / 60.0;
const SMALLEST_ZOOM: f64 = 0.001;
const NOISE_SEED: u32 = 0x9e37_79b9;

#[derive(Clone, Copy, Debug)]
pub struct Glide {
    pub duration: f64,
    pub ease: Ease,
}

struct Ride<T> {
    from: T,
    to: T,
    glide: Glide,
    elapsed: f64,
    playing: Playing,
}

struct Shake {
    left: f64,
    intensity: f64,
}

struct Follow {
    node: Node,
    lerp: f64,
    owed: f64,
}

pub(super) struct Eye {
    pub(super) root: Node,
    pub(super) view: Rect,
    pub(super) scroll: Point,
    pub(super) pixel_origin: Point,
    pub(super) zoom: f64,
    pub(super) background: Option<Paint>,
    pub(super) is_visible: bool,
    pub(super) is_rounding: bool,
    bounds: Option<Rect>,
    pan: Option<Ride<Point>>,
    zooming: Option<Ride<f64>>,
    shake: Option<Shake>,
    follow: Option<Follow>,
    follow_offset: Point,
    shift: Point,
}

fn ride<T: Copy>(from: T, to: T, glide: Glide) -> Ride<T> {
    Ride {
        from,
        to,
        glide,
        elapsed: 0.0,
        playing: Playing::default(),
    }
}

impl<T> Ride<T> {
    fn share(&mut self, delta: f64) -> Option<f64> {
        self.elapsed += delta;
        (self.elapsed < self.glide.duration)
            .then(|| self.glide.ease.at(self.elapsed / self.glide.duration))
    }
}

fn clamped(value: f64, low: f64, room: f64) -> f64 {
    value.min(low + room.max(0.0)).max(low)
}

impl Eye {
    pub(super) const fn new(root: Node, view: Rect) -> Self {
        Self {
            root,
            view,
            scroll: Point::new(0.0, 0.0),
            pixel_origin: Point::new(0.0, 0.0),
            zoom: 1.0,
            background: None,
            is_visible: true,
            is_rounding: true,
            bounds: None,
            pan: None,
            zooming: None,
            shake: None,
            follow: None,
            follow_offset: Point::new(0.0, 0.0),
            shift: Point::new(0.0, 0.0),
        }
    }

    const fn half(&self) -> Point {
        Point::new(self.view.width / 2.0, self.view.height / 2.0)
    }

    pub(super) const fn bounds(&self) -> Option<Rect> {
        self.bounds
    }

    pub(super) fn set_bounds(&mut self, bounds: Rect) {
        self.bounds = Some(bounds);
        self.scroll = self.inside(self.scroll);
    }

    pub(super) const fn set_zoom(&mut self, zoom: f64) {
        self.zoom = if zoom == 0.0 { SMALLEST_ZOOM } else { zoom };
    }

    pub(super) const fn set_follow_offset(&mut self, offset: Point) {
        self.follow_offset = offset;
    }

    fn inside(&self, scroll: Point) -> Point {
        let Some(bounds) = self.bounds else {
            return scroll;
        };
        let shown = Size::new(self.view.width / self.zoom, self.view.height / self.zoom);
        let low = Point::new(
            bounds.x + (shown.width - self.view.width) / 2.0,
            bounds.y + (shown.height - self.view.height) / 2.0,
        );
        Point::new(
            clamped(scroll.x, low.x, bounds.width - shown.width),
            clamped(scroll.y, low.y, bounds.height - shown.height),
        )
    }

    fn scroll_to(&self, middle: Point) -> Point {
        let half = self.half();
        self.inside(Point::new(middle.x - half.x, middle.y - half.y))
    }

    pub(super) fn centre_on(&mut self, middle: Point) {
        self.scroll = self.scroll_to(middle);
    }

    pub(super) fn midpoint(&self) -> Point {
        let (scroll, half) = (self.inside(self.scroll), self.half());
        Point::new(scroll.x + half.x, scroll.y + half.y)
    }

    pub(super) fn seen(&self) -> Rect {
        let middle = self.midpoint();
        let size = Size::new(
            floor(self.view.width / self.zoom + 0.5),
            floor(self.view.height / self.zoom + 0.5),
        );
        let corner = Point::new(
            floor(middle.x - size.width / 2.0 + 0.5),
            floor(middle.y - size.height / 2.0 + 0.5),
        );
        Rect::new(corner, size)
    }

    pub(super) fn matrix(&self) -> Matrix {
        self.matrix_at(self.zoom)
    }

    fn matrix_at(&self, zoom: f64) -> Matrix {
        let half = self.half();
        Matrix::placed(&Place {
            at: Point::new(
                floor(self.view.x + half.x + 0.5),
                floor(self.view.y + half.y + 0.5),
            ),
            rotation: 0.0,
            scale: Point::new(zoom, zoom),
        })
        .times(&Matrix::moved(Point::new(-half.x, -half.y)))
    }

    pub(super) fn shaken(&self) -> Matrix {
        self.matrix_at(f64::from(narrow(self.zoom)))
            .times(&Matrix::moved(self.shift))
    }

    pub(super) fn world_point(&self, at: Point) -> Point {
        let Point { x, y } = self.matrix().undo(at);
        Point::new(x + self.scroll.x, y + self.scroll.y)
    }

    pub(super) fn screen_point(&self, world: Point) -> Point {
        let moved = Point::new(world.x - self.scroll.x, world.y - self.scroll.y);
        self.matrix().apply(moved)
    }

    pub(super) fn pan(&mut self, middle: Point, glide: Glide) -> Playing {
        self.stop_pan();
        let ride = ride(self.scroll, middle, glide);
        self.pan.insert(ride).playing.clone()
    }

    pub(super) fn zoom_to(&mut self, zoom: f64, glide: Glide) -> Playing {
        self.stop_zoom();
        let ride = ride(self.zoom, zoom, glide);
        self.zooming.insert(ride).playing.clone()
    }

    pub(super) const fn is_panning(&self) -> bool {
        self.pan.is_some()
    }

    pub(super) const fn is_zooming(&self) -> bool {
        self.zooming.is_some()
    }

    pub(super) fn stop_pan(&mut self) {
        if let Some(ride) = self.pan.take() {
            ride.playing.stop();
        }
    }

    pub(super) fn stop_zoom(&mut self) {
        if let Some(ride) = self.zooming.take() {
            ride.playing.stop();
        }
    }

    pub(super) const fn shake(&mut self, duration: f64, intensity: f64) {
        if self.shake.is_none() {
            self.shake = Some(Shake {
                left: duration,
                intensity,
            });
        }
    }

    pub(super) fn follow(&mut self, node: Node, lerp: f64) {
        self.follow = Some(Follow {
            node,
            lerp: lerp.clamp(0.0, 1.0),
            owed: 0.0,
        });
        self.is_rounding = false;
    }

    pub(super) fn stop_follow(&mut self) {
        self.follow = None;
    }

    fn step_pan(&mut self, delta: f64) {
        let Some(mut ride) = self.pan.take() else {
            return;
        };
        let target = self.scroll_to(ride.to);
        if let Some(share) = ride.share(delta) {
            self.scroll = Point::new(
                lerp(ride.from.x, target.x, share),
                lerp(ride.from.y, target.y, share),
            );
            self.pan = Some(ride);
        } else {
            self.scroll = target;
            ride.playing.finish();
        }
    }

    fn step_zoom(&mut self, delta: f64) {
        let Some(mut ride) = self.zooming.take() else {
            return;
        };
        if let Some(share) = ride.share(delta) {
            self.zoom = lerp(ride.from, ride.to, share);
            self.zooming = Some(ride);
        } else {
            self.zoom = ride.to;
            ride.playing.finish();
        }
    }

    fn step_shake(&mut self, delta: f64, noise: [f64; 2]) {
        let Some(mut shake) = self.shake.take() else {
            return;
        };
        shake.left -= delta;
        self.shift = Point::default();
        if shake.left <= 0.0 {
            return;
        }
        let [across, along] = noise.map(|noise| (noise * 2.0 - 1.0) * shake.intensity * self.zoom);
        self.shift = Point::new(across * self.view.width, along * self.view.height);
        if self.is_rounding {
            self.shift = Point::new(floor(self.shift.x + 0.5), floor(self.shift.y + 0.5));
        }
        self.shake = Some(shake);
    }

    fn step_follow(&mut self, nodes: &Nodes) {
        let half = self.half();
        let Some(follow) = &mut self.follow else {
            return;
        };
        let mut frames = mem::take(&mut follow.owed) / FRAME_MS;
        if self.pan.is_some() || nodes.get(follow.node).is_none() {
            return;
        }
        let target = Point::new(
            nodes.value(follow.node, Prop::X) - self.follow_offset.x - half.x,
            nodes.value(follow.node, Prop::Y) - self.follow_offset.y - half.y,
        );
        while frames > 0.0 {
            let share = follow.lerp * frames.min(1.0);
            self.scroll.x = lerp(self.scroll.x, target.x, share);
            self.scroll.y = lerp(self.scroll.y, target.y, share);
            frames -= 1.0;
        }
    }

    pub(super) fn on_pixel(&self, at: Point) -> Point {
        let Point { x, y } = self.pixel_origin;
        Point::new(floor(at.x - x) + x, floor(at.y - y) + y)
    }

    fn settle(&mut self) {
        if self.is_rounding {
            self.scroll = self.on_pixel(self.scroll);
        }
        self.scroll = self.inside(self.scroll);
    }

    fn is_busy(&self) -> bool {
        let has_shifted = self.shift != Point::default();
        self.is_panning() || self.is_zooming() || self.shake.is_some() || has_shifted
    }
}

pub(super) struct Cameras {
    eyes: Vec<Option<Eye>>,
    noise: u32,
    is_changed: bool,
    is_gliding: bool,
}

impl Cameras {
    pub(super) fn new(eyes: Vec<Eye>) -> Self {
        Self {
            eyes: eyes.into_iter().map(Some).collect(),
            noise: NOISE_SEED,
            is_changed: true,
            is_gliding: false,
        }
    }

    pub(super) fn add(&mut self, eye: Eye) -> usize {
        self.eyes.push(Some(eye));
        self.is_changed = true;
        self.eyes.len() - 1
    }

    pub(super) fn remove(&mut self, index: usize) {
        if let Some(eye) = self.eyes.get_mut(index) {
            *eye = None;
            self.is_changed = true;
        }
    }

    pub(super) fn eyes(&self) -> impl Iterator<Item = &Eye> {
        self.eyes.iter().flatten()
    }

    pub(super) fn get(&self, index: usize) -> Option<&Eye> {
        self.eyes.get(index)?.as_ref()
    }

    pub(super) fn edit(&mut self, index: usize) -> Option<&mut Eye> {
        self.is_changed = true;
        self.eyes.get_mut(index)?.as_mut()
    }

    pub(super) fn resize(&mut self, from: Size, to: Size) {
        for eye in self.eyes.iter_mut().flatten() {
            if eye.view == Rect::new(Point::default(), from) {
                eye.view = Rect::new(Point::default(), to);
            }
        }
        self.is_changed = true;
    }

    pub(super) fn is_resting(&self) -> bool {
        !self.is_changed && !self.is_gliding && !self.eyes().any(Eye::is_busy)
    }

    fn random(&mut self) -> f64 {
        self.noise ^= self.noise << 13;
        self.noise ^= self.noise >> 17;
        self.noise ^= self.noise << 5;
        f64::from(self.noise) / f64::from(u32::MAX)
    }

    pub(super) fn step(&mut self, delta: f64, speed: f64) {
        let noise = [self.random(), self.random()];
        for eye in self.eyes.iter_mut().flatten() {
            self.is_changed |= eye.is_busy();
            eye.step_pan(delta);
            eye.step_zoom(delta);
            eye.step_shake(delta * speed, noise);
            if let Some(follow) = &mut eye.follow {
                follow.owed += delta;
            }
        }
    }

    pub(super) fn settle(&mut self, nodes: &Nodes) {
        self.is_gliding = false;
        for eye in self.eyes.iter_mut().flatten() {
            let before = eye.scroll;
            eye.step_follow(nodes);
            eye.settle();
            self.is_gliding |= eye.scroll != before;
        }
        self.is_changed |= self.is_gliding;
    }

    pub(super) const fn take_changed(&mut self) -> bool {
        mem::replace(&mut self.is_changed, false)
    }
}
