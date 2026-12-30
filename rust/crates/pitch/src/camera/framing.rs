use alloc::{vec, vec::Vec};

use domain::{events::CameraState, square::Square};

use super::{
    Reason,
    aim::{Framing, point_box},
    area::{narrowed, shifted},
    close_up::inner_area,
    controller::{CameraController, Framed, Manner, REFRAME_MS, Shot, View, Work, project},
    lens::is_same,
};
use crate::{
    maths::hypot,
    show::ScreenRect,
    stage::{Ease, Glide, Point},
};

const CURSOR_MS: f64 = 200.0;
const NUDGE_ROOM_PX: f64 = 48.0;
const PAN_DEADBAND_PX: f64 = 64.0;

struct Track {
    points: Vec<Point>,
    duration: f64,
    anchor: Point,
}

struct Nudge {
    required: Vec<Point>,
    area: ScreenRect,
    held: Point,
    duration: f64,
}

struct Stay<'a> {
    required: &'a [Point],
    centre: Point,
    held: Point,
}

fn sign(value: f64) -> f64 {
    if is_same(value, 0.0) {
        0.0
    } else {
        value.signum()
    }
}

fn first_of(points: &[Point]) -> &[Point] {
    points.get(..1).unwrap_or(points)
}

fn shot(track: &Track) -> Shot {
    Shot {
        points: track.points.clone(),
        action: vec![track.anchor],
        anchor: track.anchor,
    }
}

impl CameraController {
    pub fn focus_square(&self, square: Square, duration: f64) {
        self.focus_squares(&[square], duration);
    }

    pub fn focus_squares(&self, squares: &[Square], duration: f64) {
        self.focus_points(project(squares), duration);
    }

    pub(super) fn focus_points(&self, points: Vec<Point>, duration: f64) {
        if self.is_manual.get() {
            return;
        }
        if let Some(anchor) = points.first().copied() {
            self.track_points(Track {
                points,
                duration,
                anchor,
            });
        }
    }

    fn held_centre(&self) -> Point {
        match &*self.view.borrow() {
            View::Framed(framed) if self.lens.eye().is_panning() => framed.centre,
            View::Overview | View::Following(_) | View::Framed(_) | View::Free => {
                self.lens.eye().midpoint()
            }
        }
    }

    fn manner(&self) -> Option<Manner> {
        match &*self.view.borrow() {
            View::Framed(framed) => Some(framed.manner),
            View::Overview | View::Following(_) | View::Free => None,
        }
    }

    fn may_stay(&self, stay: &Stay<'_>, area: ScreenRect) -> bool {
        let zoom = self.lens.zoom();
        let shift = self
            .glass(area, zoom)
            .shift_into_area(stay.required, stay.held);
        if shift != Point::default() {
            return false;
        }
        let (centre, held) = (stay.centre, stay.held);
        self.is_phone() || hypot(centre.x - held.x, centre.y - held.y) * zoom <= PAN_DEADBAND_PX
    }

    fn track_points(&self, track: Track) {
        let (manner, held) = (self.manner(), self.held_centre());
        self.cancel_camera_work(Work::AllButThePan);
        let area = self.clear_area_now();
        let shot = shot(&track);
        if manner == Some(Manner::Nudge) && !self.is_phone() {
            return self.nudge_track(track, (area, held, shot));
        }
        self.frame_track(&track, (manner, held, area, shot));
    }

    fn nudge_track(&self, track: Track, (area, held, shot): (ScreenRect, Point, Shot)) {
        self.nudge(
            shot,
            &Nudge {
                required: track.points,
                area,
                held,
                duration: track.duration,
            },
        );
    }

    fn frame_track(
        &self,
        track: &Track,
        (manner, held, area, shot): (Option<Manner>, Point, ScreenRect, Shot),
    ) {
        let current = self.lens.zoom();
        let wanted = point_box(&track.points);
        let zoom = self.action_zoom(&wanted, &area).unwrap_or(current);
        let aim = self.glass(area, zoom).aim(&track.points, track.anchor);
        let required = if aim.fits {
            &track.points
        } else {
            first_of(&track.points)
        };
        let centre = aim.centre;
        let stay = Stay {
            required,
            centre,
            held,
        };
        let stays = manner.is_some() && is_same(zoom, current) && self.may_stay(&stay, area);
        if !stays {
            self.glide(Framing { centre, zoom }, track.duration);
        }
        self.view.replace(View::Framed(Framed {
            shot,
            manner: Manner::Centre,
            area,
            centre: if stays { held } else { centre },
            zoom,
        }));
        if !stays {
            self.publish_state(CameraState::Active, track.duration);
        }
    }

    pub fn keep_in_view(&self, squares: &[Square]) {
        self.keep_points_in_view(project(squares));
    }

    pub(super) fn keep_points_in_view(&self, points: Vec<Point>) {
        let Some(anchor) = points.first().copied() else {
            return;
        };
        let held = self.held_centre();
        self.cancel_camera_work(Work::AllButThePan);
        let nudge = Nudge {
            required: points.clone(),
            area: self.clear_area_now(),
            held,
            duration: REFRAME_MS,
        };
        let action = points.clone();
        self.nudge(
            Shot {
                points,
                action,
                anchor,
            },
            &nudge,
        );
    }

    fn nudge(&self, shot: Shot, nudge: &Nudge) {
        let (zoom, held) = (self.lens.zoom(), nudge.held);
        let glass = self.glass(nudge.area, zoom);
        let anchor = [shot.anchor];
        let required = if glass.aim(&nudge.required, shot.anchor).fits {
            nudge.required.as_slice()
        } else {
            &anchor
        };
        let shift = glass.shift_into_area(required, held);
        let moves = hypot(shift.x, shift.y) * zoom >= 1.0;
        let room = if moves { NUDGE_ROOM_PX / zoom } else { 0.0 };
        let centre = Point::new(
            held.x + shift.x + sign(shift.x) * room,
            held.y + shift.y + sign(shift.y) * room,
        );
        if moves {
            self.glide(Framing { centre, zoom }, nudge.duration);
        }
        self.view.replace(View::Framed(Framed {
            shot,
            manner: Manner::Nudge,
            area: nudge.area,
            centre,
            zoom,
        }));
        if moves {
            self.publish_state(CameraState::Active, nudge.duration);
        }
    }

    pub fn refresh_framing(&self, reason: Reason) {
        if self.handoff.borrow().is_some() {
            return;
        }
        let view = self.view.borrow().clone();
        match view {
            View::Free => {}
            View::Overview => self.slide_overview(),
            View::Following(before) => {
                let area = self.clear_area_now();
                if reason == Reason::Resize {
                    self.follow_after_change(area);
                } else if narrowed(&before, &area) {
                    self.uncover_followed(&before, area);
                }
            }
            View::Framed(framed) => self.refresh_shot(framed, reason),
        }
    }

    fn refresh_shot(&self, framed: Framed, reason: Reason) {
        let area = self.clear_area_now();
        if reason == Reason::Resize {
            return self.reframe(framed);
        }
        let is_steered = framed.manner == Manner::Centre && self.lens.is_moving();
        if is_steered {
            if shifted(&framed.area, &area) {
                self.reaim(framed, area);
            }
        } else if narrowed(&framed.area, &area) {
            self.uncover(framed, area);
        }
    }

    fn follow_after_change(&self, area: ScreenRect) {
        if !self.lens.eye().is_zooming() {
            self.follow_in_clear_area(area);
        }
    }

    fn uncover_followed(&self, before: &ScreenRect, area: ScreenRect) {
        if self.is_phone() {
            self.follow_after_change(area);
        } else if !area.holds(before.middle()) {
            self.follow_in_clear_area(area);
        }
    }

    fn uncover(&self, framed: Framed, area: ScreenRect) {
        if self.is_phone() {
            return self.reframe(framed);
        }
        let with_new_bottom = ScreenRect {
            bottom: area.bottom,
            ..framed.area
        };
        let has_only_risen = !narrowed(&with_new_bottom, &area);
        let shot = framed.shot;
        let required = if has_only_risen {
            shot.action.clone()
        } else {
            shot.points.clone()
        };
        let held = self.held_centre();
        self.nudge(
            shot,
            &Nudge {
                required,
                area,
                held,
                duration: REFRAME_MS,
            },
        );
    }

    fn reframe(&self, framed: Framed) {
        if !self.lens.eye().is_zooming() {
            let Shot { points, anchor, .. } = framed.shot;
            self.track_points(Track {
                points,
                duration: REFRAME_MS,
                anchor,
            });
        }
    }

    fn reaim(&self, framed: Framed, area: ScreenRect) {
        let shot = &framed.shot;
        let glass = self.glass(area, framed.zoom);
        let centre = glass.aim(&shot.points, shot.anchor).centre;
        self.allow_framing(centre, self.lens.zoom().min(framed.zoom));
        if self.has_reduced_motion() {
            self.lens.eye().centre_on(centre);
        } else {
            self.lens.eye().pan(
                centre,
                Glide {
                    duration: REFRAME_MS,
                    ease: Ease::SineInOut,
                },
            );
        }
        self.view.replace(View::Framed(Framed {
            area,
            centre,
            ..framed
        }));
    }

    fn slide_overview(&self) {
        if !self.is_phone() || self.lens.eye().is_zooming() {
            return;
        }
        let Framing { centre, zoom } = self.overview_framing();
        let shown = self.lens.eye().midpoint().y;
        if (centre.y - shown).abs() * zoom <= PAN_DEADBAND_PX / 2.0 {
            return;
        }
        let zoom = self.lens.zoom();
        self.glide(Framing { centre, zoom }, REFRAME_MS);
        self.view.replace(View::Overview);
    }

    pub fn track_cursor(&self, point: Point) {
        let held = self.held_centre();
        self.cancel_camera_work(Work::AllButThePan);
        let clear = self.clear_area_now();
        let zoom = self.zoom_to_hold();
        let shot = Shot {
            points: vec![point],
            action: vec![point],
            anchor: point,
        };
        if is_same(zoom, self.lens.zoom()) {
            let nudge = Nudge {
                required: vec![point],
                area: inner_area(&clear),
                held,
                duration: CURSOR_MS,
            };
            return self.nudge(shot, &nudge);
        }
        let centre = self.glass(clear, zoom).centre_in_area(point);
        self.glide(Framing { centre, zoom }, REFRAME_MS);
        self.view.replace(View::Framed(Framed {
            shot,
            manner: Manner::Nudge,
            area: clear,
            centre,
            zoom,
        }));
    }
}
