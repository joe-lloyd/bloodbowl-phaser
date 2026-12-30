use crate::{
    ground::iso::TILE_HEIGHT,
    show::ScreenRect,
    stage::{Point, Size},
};

const TEAM_MAX_ZOOM: f64 = 42.0 / TILE_HEIGHT;
const ROOM: f64 = 1.15;
const HEAD_PX: f64 = 70.0;
const SHOULDER_PX: f64 = 50.0;
const FOOT_PX: f64 = 25.0;

#[derive(Clone, Copy, Debug)]
pub(super) struct Framing {
    pub(super) centre: Point,
    pub(super) zoom: f64,
}

pub(super) struct Border {
    pub(super) pad: f64,
    pub(super) top_inset: f64,
}

pub(super) struct Glass {
    pub(super) size: Size,
    pub(super) area: ScreenRect,
    pub(super) zoom: f64,
}

pub(super) struct Aim {
    pub(super) centre: Point,
    pub(super) fits: bool,
}

#[derive(Clone, Copy)]
struct Span {
    low: f64,
    high: f64,
}

impl Span {
    const fn along(self, anchor: f64, half: f64) -> f64 {
        if self.high - self.low <= 2.0 * half {
            f64::midpoint(self.low, self.high)
        } else {
            anchor.max(self.low + half).min(self.high - half)
        }
    }

    const fn overrun(self, shown: Self) -> f64 {
        if self.low < shown.low {
            self.low - shown.low
        } else {
            (self.high - shown.high).max(0.0)
        }
    }
}

pub(super) fn hull(points: &[Point]) -> ScreenRect {
    let nothing = ScreenRect {
        left: f64::INFINITY,
        top: f64::INFINITY,
        right: f64::NEG_INFINITY,
        bottom: f64::NEG_INFINITY,
    };
    points.iter().fold(nothing, |hull, at| ScreenRect {
        left: hull.left.min(at.x),
        top: hull.top.min(at.y),
        right: hull.right.max(at.x),
        bottom: hull.bottom.max(at.y),
    })
}

pub(super) fn point_box(points: &[Point]) -> ScreenRect {
    let hull = hull(points);
    ScreenRect {
        left: hull.left - SHOULDER_PX,
        top: hull.top - HEAD_PX,
        right: hull.right + SHOULDER_PX,
        bottom: hull.bottom + FOOT_PX,
    }
}

pub(super) fn frame(points: &[Point], size: Size, border: &Border) -> Framing {
    let hull = hull(points);
    let top = hull.top - HEAD_PX;
    let across = size.width / (hull.width() * border.pad);
    let down = (size.height - border.top_inset) / ((hull.bottom - top) * border.pad);
    let zoom = across.min(down);
    let lift = border.top_inset / (2.0 * zoom);
    Framing {
        centre: Point::new(
            f64::midpoint(hull.left, hull.right),
            f64::midpoint(top, hull.bottom) - lift,
        ),
        zoom,
    }
}

pub(super) fn fit_zoom(wanted: &ScreenRect, area: &ScreenRect) -> f64 {
    (area.width() / (wanted.width() * ROOM))
        .min(area.height() / (wanted.height() * ROOM))
        .min(TEAM_MAX_ZOOM)
}

impl Glass {
    pub(super) fn centre_in_area(&self, middle: Point) -> Point {
        let (area, size) = (&self.area, self.size);
        Point::new(
            middle.x - (area.left + area.right - size.width) / 2.0 / self.zoom,
            middle.y - (area.top + area.bottom - size.height) / 2.0 / self.zoom,
        )
    }

    pub(super) fn aim(&self, points: &[Point], anchor: Point) -> Aim {
        let wanted = point_box(points);
        let half = Size::new(
            self.area.width() / (2.0 * ROOM * self.zoom),
            self.area.height() / (2.0 * ROOM * self.zoom),
        );
        let across = Span {
            low: wanted.left,
            high: wanted.right,
        };
        let down = Span {
            low: wanted.top,
            high: wanted.bottom,
        };
        let middle = Point::new(
            across.along(anchor.x, half.width),
            down.along(anchor.y, half.height),
        );
        Aim {
            centre: self.centre_in_area(middle),
            fits: wanted.width() <= 2.0 * half.width && wanted.height() <= 2.0 * half.height,
        }
    }

    pub(super) fn shift_into_area(&self, points: &[Point], held: Point) -> Point {
        let (area, wanted) = (&self.area, point_box(points));
        let across = |edge: f64| held.x + (edge - self.size.width / 2.0) / self.zoom;
        let down = |edge: f64| held.y + (edge - self.size.height / 2.0) / self.zoom;
        let wide = Span {
            low: wanted.left,
            high: wanted.right,
        };
        let tall = Span {
            low: wanted.top,
            high: wanted.bottom,
        };
        Point::new(
            wide.overrun(Span {
                low: across(area.left),
                high: across(area.right),
            }),
            tall.overrun(Span {
                low: down(area.top),
                high: down(area.bottom),
            }),
        )
    }
}
