use crate::{
    show::Show,
    stage::{Camera, Ease, Glide, Node, Playing, Point, Rect, Size},
};

pub(super) struct Lens {
    show: Show,
    eye: Camera,
}

pub(super) const fn is_same(one: f64, other: f64) -> bool {
    (one - other).abs() <= 0.0
}

impl Lens {
    pub(super) fn new(show: &Show) -> Self {
        Self {
            show: show.clone(),
            eye: show.stage().camera(),
        }
    }

    pub(super) const fn eye(&self) -> &Camera {
        &self.eye
    }

    pub(super) fn ratio(&self) -> f64 {
        self.show.device().pixel_ratio
    }

    pub(super) fn screen(&self) -> Size {
        let (size, ratio) = (self.show.stage().size(), self.ratio());
        Size::new(size.width / ratio, size.height / ratio)
    }

    pub(super) fn size(&self) -> Size {
        let (view, ratio) = (self.eye.view(), self.ratio());
        Size::new(view.width / ratio, view.height / ratio)
    }

    pub(super) fn zoom(&self) -> f64 {
        self.eye.zoom() / self.ratio()
    }

    pub(super) fn set_zoom(&self, zoom: f64) {
        self.eye.set_zoom(zoom * self.ratio());
    }

    pub(super) fn zoom_to(&self, zoom: f64, glide: Glide) -> Playing {
        self.eye.zoom_to(zoom * self.ratio(), glide)
    }

    pub(super) fn pan(&self, centre: Point, duration: f64) {
        let ease = Ease::SineInOut;
        self.eye.pan(centre, Glide { duration, ease });
    }

    pub(super) fn is_moving(&self) -> bool {
        self.eye.is_panning() || self.eye.is_zooming()
    }

    pub(super) fn bounds(&self) -> Rect {
        self.eye.bounds().unwrap_or_default()
    }

    pub(super) fn scroll_by(&self, step: Point) {
        let scroll = self.eye.scroll();
        self.eye
            .set_scroll(Point::new(scroll.x + step.x, scroll.y + step.y));
    }

    fn offset_of(&self, at: Point) -> Point {
        let (size, zoom) = (self.size(), self.zoom());
        Point::new(
            (at.x - size.width / 2.0) / zoom,
            (at.y - size.height / 2.0) / zoom,
        )
    }

    pub(super) fn world_at(&self, at: Point) -> Point {
        let (middle, away) = (self.eye.midpoint(), self.offset_of(at));
        Point::new(middle.x + away.x, middle.y + away.y)
    }

    pub(super) fn show_at(&self, at: Point, world: Point) {
        let away = self.offset_of(at);
        self.eye
            .centre_on(Point::new(world.x - away.x, world.y - away.y));
    }

    pub(super) fn follow(&self, node: Node, lerp: f64) {
        self.eye.follow(node, lerp);
    }
}
