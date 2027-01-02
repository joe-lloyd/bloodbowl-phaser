use alloc::{rc::Rc, vec, vec::Vec};
use core::cell::{Cell, RefCell};

use domain::{
    events::{CameraState, CameraStateChanged, Event},
    game::Match,
    json::Json,
    square::Square,
    state::{questions::Pending, words::Venue},
};

use super::{
    Reason,
    aim::{Border, Framing, Glass, fit_zoom, frame, point_box},
    area::{clear_area, default_hud_rects},
    close_up::close_zoom,
    lens::{Lens, is_same},
    phone::{phone_area, phone_zoom},
};
use crate::{
    ground::Grounds,
    iso::grid_to_pixel,
    maths::{floor, hypot, whole},
    show::{Panels, ScreenRect, Show},
    stage::{Ease, Glide, Node, Playing, Point, Rect, Size},
};

pub const CAMERA_INTRO_MS: f64 = 1250.0;
pub const MOVE_MS: f64 = 700.0;
pub const FIT_MS: f64 = 420.0;
pub const TEAM_MS: f64 = 650.0;
pub(super) const REFRAME_MS: f64 = 350.0;

pub(super) const BACKGROUND: u32 = 0x000b_0805;
const HANDOFF_MS: f64 = 1250.0;
const FOLLOW_MS: f64 = 400.0;
const FOLLOW_SHARE: f64 = 0.08;
const INTRO_SHARE: f64 = 0.72;
const LEAST_ZOOM_SHARE: f64 = 0.8;
const SAME_ZOOM: f64 = 0.001;
const MOST_ZOOM: f64 = 4.0;
const CLOSE_UP_ZOOM: f64 = 1.1;
const MEDIUM_ZOOM: f64 = 0.7;
const GRIP_SLACK_PX: f64 = 8.0;
const WHOLE_PITCH: Border = Border {
    pad: 1.06,
    top_inset: 96.0,
};
const LOOSE: Border = Border {
    pad: 1.12,
    top_inset: 0.0,
};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(super) enum Work {
    Everything,
    AllButThePan,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(super) enum Manner {
    Centre,
    Nudge,
}

#[derive(Clone, Debug)]
pub(super) struct Shot {
    pub(super) points: Vec<Point>,
    pub(super) action: Vec<Point>,
    pub(super) anchor: Point,
}

#[derive(Clone, Debug)]
pub(super) struct Framed {
    pub(super) shot: Shot,
    pub(super) manner: Manner,
    pub(super) area: ScreenRect,
    pub(super) centre: Point,
    pub(super) zoom: f64,
}

#[derive(Clone, Debug)]
pub(super) enum View {
    Overview,
    Following(ScreenRect),
    Framed(Framed),
    Free,
}

pub struct CameraController {
    pub(super) show: Show,
    pub(super) lens: Lens,
    pub(super) view: RefCell<View>,
    pub(super) is_manual: Cell<bool>,
    pub(super) handoff: RefCell<Option<Playing>>,
    grounds: Grounds,
    has_coach_zoomed: Cell<bool>,
    held_zoom: Cell<Option<f64>>,
    size: Cell<Size>,
    min_zoom: Cell<f64>,
    grip: Cell<Option<Grip>>,
}

#[derive(Clone, Copy)]
struct Grip {
    at: Point,
    world: Point,
}

fn milliseconds(duration: f64) -> Json {
    Json::Whole(whole(duration).into())
}

fn asks_for_kickoff_event(game: &Match) -> bool {
    matches!(game.pending, Some(Pending::KickoffEvent(_)))
}

pub(super) fn project(squares: &[Square]) -> Vec<Point> {
    squares.iter().copied().map(grid_to_pixel).collect()
}

impl CameraController {
    #[must_use]
    pub fn dugout(&self, seat: usize) -> &[Point] {
        self.grounds.dugouts.get(seat).map_or(&[], Vec::as_slice)
    }

    #[must_use]
    pub fn new(show: &Show, grounds: Grounds) -> Rc<Self> {
        let lens = Lens::new(show);
        lens.eye().set_background(BACKGROUND);
        lens.eye()
            .set_pixel_origin(Point::new(grounds.world.x, grounds.world.y));
        lens.eye().set_bounds(grounds.world);
        let camera = Rc::new(Self {
            show: show.clone(),
            size: Cell::new(lens.screen()),
            lens,
            grounds,
            view: RefCell::new(View::Overview),
            is_manual: Cell::default(),
            handoff: RefCell::default(),
            has_coach_zoomed: Cell::default(),
            held_zoom: Cell::default(),
            min_zoom: Cell::new(f64::INFINITY),
            grip: Cell::default(),
        });
        camera.bind_input();
        camera.snap(camera.overview_framing());
        camera
    }

    pub(super) fn is_phone(&self) -> bool {
        self.show.device().is_phone
    }

    pub(super) fn has_reduced_motion(&self) -> bool {
        self.show.device().has_reduced_motion
    }

    pub(super) fn glass(&self, area: ScreenRect, zoom: f64) -> Glass {
        Glass {
            size: self.lens.screen(),
            area,
            zoom,
        }
    }

    pub(super) fn overview_framing(&self) -> Framing {
        let corners = &self.grounds.corners;
        if !self.is_phone() {
            let dugouts = self.grounds.dugouts.iter().flatten();
            let points: Vec<Point> = corners
                .iter()
                .chain(dugouts)
                .chain(&self.grounds.sidelines)
                .copied()
                .collect();
            return frame(&points, self.lens.screen(), &WHOLE_PITCH);
        }
        let zoom = frame(corners, self.lens.screen(), &WHOLE_PITCH).zoom;
        let centre = frame(corners, self.lens.screen(), &LOOSE).centre;
        let glass = self.glass(self.clear_area_now(), zoom);
        Framing {
            centre: Point::new(centre.x, glass.centre_in_area(centre).y),
            zoom,
        }
    }

    pub(super) fn snap(&self, Framing { centre, zoom }: Framing) {
        self.allow_framing(centre, zoom);
        self.lens.set_zoom(zoom);
        self.lens.eye().centre_on(centre);
    }

    pub(super) fn glide(&self, to: Framing, duration: f64) -> Option<Playing> {
        self.stop_follow();
        self.view.replace(View::Free);
        if self.has_reduced_motion() {
            self.snap(to);
            return None;
        }
        let zoom = self.lens.zoom();
        self.allow_framing(to.centre, zoom.min(to.zoom));
        let ease = Ease::SineInOut;
        let zooming =
            (!is_same(to.zoom, zoom)).then(|| self.lens.zoom_to(to.zoom, Glide { duration, ease }));
        self.lens.pan(to.centre, duration);
        zooming
    }

    pub(super) fn allow_framing(&self, centre: Point, zoom: f64) {
        let least = self.min_zoom.get().min(zoom * LEAST_ZOOM_SHARE);
        self.min_zoom.set(least);
        let (bounds, size) = (self.lens.bounds(), self.lens.size());
        let half = Size::new(size.width / (2.0 * zoom), size.height / (2.0 * zoom));
        let left = bounds.x.min(centre.x - half.width);
        let top = bounds.y.min(centre.y - half.height);
        let right = bounds.right().max(centre.x + half.width);
        let bottom = bounds.bottom().max(centre.y + half.height);
        self.lens.eye().set_bounds(Rect::new(
            Point::new(left, top),
            Size::new(right - left, bottom - top),
        ));
    }

    pub(super) fn cancel_camera_work(&self, work: Work) {
        self.grip.set(None);
        if let Some(handoff) = self.handoff.take() {
            handoff.stop();
        }
        if work == Work::Everything {
            self.lens.eye().stop_pan();
        }
        self.lens.eye().stop_zoom();
        self.stop_follow();
    }

    pub(super) fn publish_state(&self, state: CameraState, duration: f64) {
        self.show
            .tell(&Event::CameraStateChanged(CameraStateChanged {
                state,
                duration: milliseconds(duration),
            }));
    }

    pub fn intro(&self) {
        self.cancel_camera_work(Work::Everything);
        let target = self.overview_framing();
        self.view.replace(View::Overview);
        if self.has_reduced_motion() {
            self.snap(target);
            return;
        }
        let size = self.lens.size();
        let on_a_pixel = |middle: f64, length: f64| floor(middle - length / 2.0) + length / 2.0;
        let centre = if self.lens.eye().is_rounding() {
            Point::new(
                on_a_pixel(target.centre.x, size.width),
                on_a_pixel(target.centre.y, size.height),
            )
        } else {
            target.centre
        };
        let zoom = target.zoom * INTRO_SHARE;
        self.snap(Framing { centre, zoom });
        let glide = Glide {
            duration: CAMERA_INTRO_MS,
            ease: Ease::CubicInOut,
        };
        self.lens.zoom_to(target.zoom, glide);
    }

    pub fn overview(&self, duration: f64) {
        self.cancel_camera_work(Work::Everything);
        if self.keeps_coach_zoom() {
            return;
        }
        self.glide(self.overview_framing(), duration);
        self.view.replace(View::Overview);
        self.publish_state(CameraState::Neutral, duration);
    }

    fn keeps_coach_zoom(&self) -> bool {
        self.holds_close() || (self.has_coach_zoomed.get() && self.is_phone())
    }

    pub(super) fn action_zoom(&self, wanted: &ScreenRect, area: &ScreenRect) -> Option<f64> {
        if self.holds_close() {
            return Some(self.zoom_to_hold());
        }
        let current = self.lens.zoom();
        let phone = || {
            if self.has_coach_zoomed.get() {
                current
            } else {
                phone_zoom(fit_zoom(wanted, area), current)
            }
        };
        self.is_phone().then(phone)
    }

    pub fn fit_squares(self: &Rc<Self>, squares: &[Square], duration: f64) {
        self.fit_points(&project(squares), duration);
    }

    pub fn fit_points(self: &Rc<Self>, points: &[Point], duration: f64) {
        if self.is_manual.get() || points.is_empty() {
            return;
        }
        self.cancel_camera_work(Work::Everything);
        let (area, wanted) = (self.clear_area_now(), point_box(points));
        let zoom = self
            .action_zoom(&wanted, &area)
            .unwrap_or_else(|| fit_zoom(&wanted, &area));
        let anchor = wanted.middle();
        let centre = self.glass(area, zoom).aim(points, anchor).centre;
        let zooming = self.glide(Framing { centre, zoom }, duration);
        self.view.replace(View::Framed(Framed {
            shot: Shot {
                points: points.to_vec(),
                action: vec![anchor],
                anchor,
            },
            manner: Manner::Centre,
            area,
            centre,
            zoom,
        }));
        if let Some(zooming) = zooming {
            self.fit_again_after(zooming, points.to_vec());
        }
        let is_sudden = self.has_reduced_motion();
        self.publish_state(CameraState::Active, if is_sudden { 0.0 } else { duration });
    }

    fn fit_again_after(self: &Rc<Self>, zooming: Playing, points: Vec<Point>) {
        let (this, size) = (Rc::clone(self), self.lens.screen());
        self.show.stage().spawn(async move {
            zooming.await?;
            if this.handoff.borrow().is_none() && size != this.lens.screen() {
                this.fit_points(&points, REFRAME_MS);
            }
            Ok(())
        });
    }

    pub fn handoff(self: &Rc<Self>, all: &[Square], next: &[Square]) {
        self.release();
        let first = if next.is_empty() { all } else { next };
        if self.is_phone() || self.holds_close() {
            return self.hand_over(first, TEAM_MS);
        }
        if self.has_reduced_motion() {
            return self.hand_over(first, 0.0);
        }
        self.hand_over(all, TEAM_MS);
        let (this, next) = (Rc::clone(self), next.to_vec());
        let handoff = self.show.stage().after(HANDOFF_MS, move || {
            this.handoff.take();
            this.fit_squares(&next, TEAM_MS);
        });
        self.handoff.replace(Some(handoff));
    }

    fn hand_over(self: &Rc<Self>, squares: &[Square], duration: f64) {
        if squares.is_empty() {
            self.overview(duration);
        } else {
            self.fit_squares(squares, duration);
        }
    }

    #[must_use]
    pub fn clear_area_now(&self) -> ScreenRect {
        let size = self.lens.screen();
        let panels = if asks_for_kickoff_event(&self.show.seen()) {
            Panels::Reserved
        } else {
            Panels::Shown
        };
        let surround = self.show.surround();
        let panels = surround
            .and_then(|surround| surround.panels(size, panels))
            .unwrap_or_else(|| default_hud_rects(size));
        if self.is_phone() {
            phone_area(&panels, size)
        } else {
            clear_area(size, &panels)
        }
    }

    pub fn follow(&self, node: Node) {
        if self.is_manual.get() {
            return;
        }
        self.cancel_camera_work(Work::Everything);
        let share = if self.has_reduced_motion() {
            1.0
        } else {
            FOLLOW_SHARE
        };
        self.lens.follow(node, share);
        self.follow_in_clear_area(self.clear_area_now());
        self.publish_state(CameraState::Active, FOLLOW_MS);
    }

    pub(super) fn follow_in_clear_area(&self, area: ScreenRect) {
        self.view.replace(View::Following(area));
        let (size, zoom) = (self.lens.size(), self.lens.zoom());
        self.lens.eye().set_follow_offset(Point::new(
            (area.left + area.right - size.width) / (2.0 * zoom),
            (area.top + area.bottom - size.height) / (2.0 * zoom),
        ));
    }

    pub fn stop_follow(&self) {
        if matches!(*self.view.borrow(), View::Following(_)) {
            self.lens.eye().stop_follow();
        } else {
            return;
        }
        self.view.replace(View::Free);
    }

    pub fn release(&self) {
        self.cancel_camera_work(Work::Everything);
        self.is_manual.set(false);
    }

    pub fn forget_coach_zoom(&self) {
        self.release();
        self.has_coach_zoomed.set(false);
    }

    pub fn reset(&self, duration: f64) {
        self.forget_coach_zoom();
        self.overview(duration);
    }

    pub fn shake(&self, duration: f64, intensity: f64) {
        self.lens.eye().shake(duration, intensity);
    }

    fn least_zoom(&self) -> f64 {
        let (bounds, size) = (self.lens.bounds(), self.lens.size());
        let least = self.min_zoom.get();
        let is_painted = match self.show.live().format.venue {
            Venue::Stadium | Venue::Deathbowl => true,
            Venue::Street | Venue::Beach | Venue::GutterStreet | Venue::GutterSewer => false,
        };
        if is_painted {
            let fill = (size.width / bounds.width).max(size.height / bounds.height);
            least.min(fill)
        } else {
            least
        }
    }

    fn grip_at(&self, at: Point) -> Grip {
        let held = self.grip.get();
        let is_near = |grip: &Grip| hypot(grip.at.x - at.x, grip.at.y - at.y) <= GRIP_SLACK_PX;
        held.filter(is_near).unwrap_or_else(|| Grip {
            at,
            world: self.lens.world_at(at),
        })
    }

    pub fn zoom_at(&self, at: Point, factor: f64) {
        self.pinch(at, Point::default(), factor);
    }

    pub fn pinch(&self, from: Point, step: Point, factor: f64) {
        let grip = self.grip_at(from);
        self.take_over();
        self.has_coach_zoomed.set(true);
        let least = self.least_zoom();
        let zoom = (self.lens.zoom() * factor)
            .max(least)
            .min((least * 1.2).max(MOST_ZOOM));
        self.lens.set_zoom(zoom);
        let at = Point::new(grip.at.x + step.x, grip.at.y + step.y);
        self.lens.show_at(at, grip.world);
        self.grip.set(Some(Grip { at, ..grip }));
    }

    pub fn zoom_on(&self, point: Point, factor: f64) {
        let (size, zoom) = (self.lens.screen(), self.lens.zoom());
        let middle = self.lens.eye().midpoint();
        let at = Point::new(
            size.width / 2.0 + (point.x - middle.x) * zoom,
            size.height / 2.0 + (point.y - middle.y) * zoom,
        );
        self.zoom_at(at, factor);
        if self.holds_close() {
            self.held_zoom.set(Some(self.lens.zoom()));
        }
    }

    pub fn hold_close(&self) {
        let close = || self.lens.zoom().max(close_zoom(self.lens.screen().height));
        let held = self.held_zoom.get().unwrap_or_else(close);
        self.held_zoom.set(Some(held));
    }

    #[must_use]
    pub fn close_up(self: &Rc<Self>, squares: &[Square], duration: f64) -> bool {
        if self.keeps_coach_zoom() || self.is_manual.get() {
            self.keep_in_view(squares);
            return false;
        }
        self.held_zoom.set(Some(CLOSE_UP_ZOOM));
        self.fit_squares(squares, duration);
        true
    }

    #[must_use]
    pub fn medium_shot(self: &Rc<Self>, points: &[Point], duration: f64) -> bool {
        if self.keeps_coach_zoom() || self.is_manual.get() {
            return false;
        }
        let fit = fit_zoom(&point_box(points), &self.clear_area_now());
        let zoom = fit.clamp(MEDIUM_ZOOM, CLOSE_UP_ZOOM);
        self.held_zoom.set(Some(zoom));
        self.fit_points(points, duration);
        true
    }

    pub(super) fn zoom_to_hold(&self) -> f64 {
        let zoom = self.lens.zoom();
        let is_wanted = |held: &f64| (held - zoom).abs() >= SAME_ZOOM;
        self.held_zoom.get().filter(is_wanted).unwrap_or(zoom)
    }

    pub fn let_go_of_zoom(&self) {
        self.held_zoom.set(None);
    }

    #[must_use]
    pub const fn holds_close(&self) -> bool {
        self.held_zoom.get().is_some()
    }

    pub fn pan_by(&self, step: Point) {
        self.take_over();
        let zoom = self.lens.zoom();
        self.lens
            .scroll_by(Point::new(-step.x / zoom, -step.y / zoom));
    }

    fn take_over(&self) {
        self.is_manual.set(true);
        self.cancel_camera_work(Work::Everything);
        self.view.replace(View::Free);
        self.publish_state(CameraState::Active, 0.0);
    }

    pub(super) fn notice_size(&self) {
        let size = self.lens.screen();
        let before = self.size.replace(size);
        if before == size {
            return;
        }
        if self.is_phone() {
            self.turn_with_phone(before);
        } else {
            self.refresh_framing(Reason::Resize);
        }
    }

    fn turn_with_phone(&self, before: Size) {
        if matches!(*self.view.borrow(), View::Overview) {
            self.cancel_camera_work(Work::Everything);
            self.snap(self.overview_framing());
            return;
        }
        let (size, ratio) = (self.lens.screen(), self.lens.ratio());
        self.lens.scroll_by(Point::new(
            (before.width - size.width) * ratio / 2.0,
            (before.height - size.height) * ratio / 2.0,
        ));
        self.lens.eye().stop_zoom();
        self.refresh_framing(Reason::Resize);
    }
}
