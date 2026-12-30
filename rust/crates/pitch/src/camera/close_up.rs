use crate::{ground::iso::TILE_HEIGHT, show::ScreenRect};

const TILES_DOWN_THE_SCREEN: f64 = 12.0;
const CLOSEST: f64 = 2.4;
const FURTHEST: f64 = 0.9;
const EDGE_SHARE: f64 = 0.2;

pub(super) fn close_zoom(screen_height: f64) -> f64 {
    (screen_height / (TILES_DOWN_THE_SCREEN * TILE_HEIGHT)).clamp(FURTHEST, CLOSEST)
}

pub(super) fn inner_area(area: &ScreenRect) -> ScreenRect {
    let (across, down) = (area.width() * EDGE_SHARE, area.height() * EDGE_SHARE);
    ScreenRect {
        left: area.left + across,
        top: area.top + down,
        right: area.right - across,
        bottom: area.bottom - down,
    }
}
