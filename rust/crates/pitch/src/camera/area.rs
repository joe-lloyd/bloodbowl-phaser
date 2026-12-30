use alloc::{vec, vec::Vec};

use crate::{show::ScreenRect, stage::Size};

const PANEL_MARGIN_PX: f64 = 24.0;
const REFRAME_TOLERANCE_PX: f64 = 8.0;

const COLUMN_PX: f64 = 288.0;
const COLUMN_SHARE: f64 = 0.4;
const EDGE_PX: f64 = 16.0;
const TITLE_HALF_PX: f64 = 260.0;
const TITLE_HEIGHT_PX: f64 = 86.0;

#[derive(Clone, Copy, PartialEq, Eq)]
enum Cuts {
    Every,
    SidesOfColumns,
}

pub(super) fn best_by<T>(
    items: impl IntoIterator<Item = T>,
    score: impl Fn(&T) -> f64,
) -> Option<T> {
    let mut best: Option<(T, f64)> = None;
    for item in items {
        let points = score(&item);
        if best.as_ref().is_none_or(|(_, most)| points > *most) {
            best = Some((item, points));
        }
    }
    best.map(|(item, _)| item)
}

pub(super) fn default_hud_rects(size: Size) -> Vec<ScreenRect> {
    let column = COLUMN_PX.min(size.width * COLUMN_SHARE);
    let (right, bottom) = (size.width - EDGE_PX, size.height - EDGE_PX);
    let middle = size.width / 2.0;
    vec![
        ScreenRect {
            left: EDGE_PX,
            top: EDGE_PX,
            right: EDGE_PX + column,
            bottom,
        },
        ScreenRect {
            left: right - column,
            top: EDGE_PX,
            right,
            bottom,
        },
        ScreenRect {
            left: middle - TITLE_HALF_PX,
            top: 0.0,
            right: middle + TITLE_HALF_PX,
            bottom: TITLE_HEIGHT_PX,
        },
    ]
}

fn without(area: ScreenRect, panel: &ScreenRect, cuts: Cuts) -> ScreenRect {
    if !panel.overlaps(&area) {
        return area;
    }
    let is_side_column = (panel.left <= area.left) != (panel.right >= area.right);
    let beside = [
        ScreenRect {
            left: area.left.max(panel.right),
            ..area
        },
        ScreenRect {
            right: area.right.min(panel.left),
            ..area
        },
    ];
    let above_or_below = [
        ScreenRect {
            top: area.top.max(panel.bottom),
            ..area
        },
        ScreenRect {
            bottom: area.bottom.min(panel.top),
            ..area
        },
    ];
    let may_cut_height = cuts == Cuts::Every || !is_side_column;
    let left_over = beside
        .into_iter()
        .chain(above_or_below.into_iter().filter(|_| may_cut_height));
    best_by(left_over, ScreenRect::room)
        .filter(|best| best.room() > 0.0)
        .unwrap_or(area)
}

pub(super) fn clear_area(size: Size, panels: &[ScreenRect]) -> ScreenRect {
    let whole = ScreenRect {
        left: PANEL_MARGIN_PX,
        top: PANEL_MARGIN_PX,
        right: size.width - PANEL_MARGIN_PX,
        bottom: size.height - PANEL_MARGIN_PX,
    };
    let mut padded: Vec<ScreenRect> = panels
        .iter()
        .map(|panel| panel.grown(PANEL_MARGIN_PX))
        .collect();
    padded.sort_by(|one, other| other.room().total_cmp(&one.room()));
    let (bands, others): (Vec<ScreenRect>, Vec<ScreenRect>) = padded
        .into_iter()
        .partition(|panel| panel.left <= 0.0 && panel.right >= size.width);
    let cuts = if bands.is_empty() {
        Cuts::Every
    } else {
        Cuts::SidesOfColumns
    };
    bands
        .iter()
        .chain(&others)
        .fold(whole, |area, panel| without(area, panel, cuts))
}

pub(super) fn shifted(previous: &ScreenRect, area: &ScreenRect) -> bool {
    [
        area.left - previous.left,
        area.right - previous.right,
        area.top - previous.top,
        area.bottom - previous.bottom,
    ]
    .iter()
    .any(|step| step.abs() > REFRAME_TOLERANCE_PX)
}

pub(super) fn narrowed(previous: &ScreenRect, area: &ScreenRect) -> bool {
    [
        area.left - previous.left,
        previous.right - area.right,
        area.top - previous.top,
        previous.bottom - area.bottom,
    ]
    .iter()
    .any(|step| *step > REFRAME_TOLERANCE_PX)
}
