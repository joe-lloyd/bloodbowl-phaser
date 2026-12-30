use super::{
    cameras::{Eye, Glide, WORLD},
    colour::Paint,
    geometry::{Point, Rect},
    handle::Stage,
    nodes::Node,
    place::Visibility,
    playing::Playing,
};

#[derive(Clone)]
pub struct Camera {
    stage: Stage,
    index: usize,
}

impl Stage {
    fn camera_at(&self, index: usize) -> Camera {
        Camera {
            stage: self.clone(),
            index,
        }
    }

    #[must_use]
    pub fn camera(&self) -> Camera {
        self.camera_at(WORLD)
    }

    #[must_use]
    pub fn add_camera(&self, view: Rect) -> Camera {
        let root = self.world();
        let index = self.change(|world| world.cameras.add(Eye::new(root, view)));
        self.camera_at(index)
    }
}

impl Camera {
    fn read<T: Default>(&self, look: impl FnOnce(&Eye) -> T) -> T {
        self.stage
            .read(|world| world.cameras.get(self.index).map_or_default(look))
    }

    fn edit(&self, edit: impl FnOnce(&mut Eye)) {
        self.stage.change(|world| {
            if let Some(eye) = world.cameras.edit(self.index) {
                edit(eye);
            }
        });
    }

    pub fn remove(&self) {
        self.stage.change(|world| world.cameras.remove(self.index));
    }

    #[must_use]
    pub fn view(&self) -> Rect {
        self.read(|eye| eye.view)
    }

    pub fn set_view(&self, view: Rect) {
        self.edit(|eye| eye.view = view);
    }

    pub fn set_visible(&self, visibility: impl Into<Visibility>) {
        let is_visible = visibility.into() == Visibility::Shown;
        self.edit(|eye| eye.is_visible = is_visible);
    }

    pub fn set_rounding(&self, is_rounding: bool) {
        self.edit(|eye| eye.is_rounding = is_rounding);
    }

    pub(crate) fn set_pixel_origin(&self, origin: Point) {
        self.edit(|eye| eye.pixel_origin = origin);
    }

    #[must_use]
    pub fn is_rounding(&self) -> bool {
        self.read(|eye| eye.is_rounding)
    }

    pub fn set_background(&self, color: u32) {
        self.edit(|eye| eye.background = Some(Paint::solid(color)));
    }

    #[must_use]
    pub fn scroll(&self) -> Point {
        self.read(|eye| eye.scroll)
    }

    pub fn set_scroll(&self, scroll: Point) {
        self.edit(|eye| eye.scroll = scroll);
    }

    #[must_use]
    pub fn zoom(&self) -> f64 {
        self.read(|eye| eye.zoom)
    }

    pub fn set_zoom(&self, zoom: f64) {
        self.edit(|eye| eye.set_zoom(zoom));
    }

    #[must_use]
    pub fn bounds(&self) -> Option<Rect> {
        self.read(Eye::bounds)
    }

    pub fn set_bounds(&self, bounds: Rect) {
        self.edit(|eye| eye.set_bounds(bounds));
    }

    pub fn centre_on(&self, middle: Point) {
        self.edit(|eye| eye.centre_on(middle));
    }

    #[must_use]
    pub fn midpoint(&self) -> Point {
        self.read(Eye::midpoint)
    }

    #[must_use]
    pub fn world_view(&self) -> Rect {
        self.read(Eye::seen)
    }

    #[must_use]
    pub fn world_point(&self, at: Point) -> Point {
        self.read(|eye| eye.world_point(at))
    }

    #[must_use]
    pub fn screen_point(&self, world: Point) -> Point {
        self.read(|eye| eye.screen_point(world))
    }

    #[expect(clippy::must_use_candidate, reason = "Most moves run on their own")]
    pub fn pan(&self, middle: Point, glide: Glide) -> Playing {
        let mut playing = Playing::default();
        self.edit(|eye| playing = eye.pan(middle, glide));
        playing
    }

    #[expect(clippy::must_use_candidate, reason = "Most moves run on their own")]
    pub fn zoom_to(&self, zoom: f64, glide: Glide) -> Playing {
        let mut playing = Playing::default();
        self.edit(|eye| playing = eye.zoom_to(zoom, glide));
        playing
    }

    #[must_use]
    pub fn is_panning(&self) -> bool {
        self.read(Eye::is_panning)
    }

    #[must_use]
    pub fn is_zooming(&self) -> bool {
        self.read(Eye::is_zooming)
    }

    pub fn stop_pan(&self) {
        self.edit(Eye::stop_pan);
    }

    pub fn stop_zoom(&self) {
        self.edit(Eye::stop_zoom);
    }

    pub fn shake(&self, duration: f64, intensity: f64) {
        self.edit(|eye| eye.shake(duration, intensity));
    }

    pub fn follow(&self, node: Node, lerp: f64) {
        self.edit(|eye| eye.follow(node, lerp));
        let at = self.stage.position(node);
        self.centre_on(at);
    }

    pub fn set_follow_offset(&self, offset: Point) {
        self.edit(|eye| eye.set_follow_offset(offset));
    }

    pub fn stop_follow(&self) {
        self.edit(Eye::stop_follow);
    }
}
