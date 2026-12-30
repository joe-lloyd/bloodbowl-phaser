use alloc::vec::Vec;

use super::area::best_by;
use crate::{ground::iso::TILE_HEIGHT, show::ScreenRect, stage::Size};

const ZOOMED_OUT_TILE_PX: f64 = 20.0;
const ZOOMED_IN_TILE_PX: f64 = 28.0;
const LEAST_CLEAR_SHARE: f64 = 0.18;
const HUD_GAP_PX: f64 = 24.0;
const CENTRED_SHARE: f64 = 2.0 / 3.0;

const PHONE_MIN_ZOOM: f64 = ZOOMED_OUT_TILE_PX / TILE_HEIGHT;
const PHONE_MAX_ZOOM: f64 = ZOOMED_IN_TILE_PX / TILE_HEIGHT;

pub(super) fn phone_zoom(fit: f64, current: f64) -> f64 {
    let wanted = fit.clamp(PHONE_MIN_ZOOM, PHONE_MAX_ZOOM);
    if current < PHONE_MIN_ZOOM {
        wanted
    } else {
        current.min(wanted)
    }
}

#[derive(Clone, Copy)]
struct Band {
    top: f64,
    bottom: f64,
}

#[derive(Clone, Copy)]
struct Gap {
    left: f64,
    right: f64,
}

struct Layout {
    bands: Vec<Band>,
    blocks: Vec<ScreenRect>,
    size: Size,
}

type Pick = fn(&[Gap], f64) -> Option<Gap>;

fn centred_gap(gaps: &[Gap], middle: f64) -> Option<Gap> {
    let around = gaps
        .iter()
        .find(|gap| gap.left <= middle && gap.right >= middle)?;
    let half = (middle - around.left).min(around.right - middle);
    Some(Gap {
        left: middle - half,
        right: middle + half,
    })
}

fn widest_gap(gaps: &[Gap], _middle: f64) -> Option<Gap> {
    best_by(gaps.iter().copied(), |gap| gap.right - gap.left)
}

fn bands_between(blocks: &[ScreenRect], size: Size) -> Vec<Band> {
    let lowest = size.height - HUD_GAP_PX;
    let tops = [HUD_GAP_PX]
        .into_iter()
        .chain(blocks.iter().map(|block| block.bottom));
    let bottoms = || {
        [lowest]
            .into_iter()
            .chain(blocks.iter().map(|block| block.top))
    };
    tops.filter(|top| *top >= HUD_GAP_PX)
        .flat_map(|top| {
            bottoms()
                .filter(move |bottom| *bottom > top && *bottom <= lowest)
                .map(move |bottom| Band { top, bottom })
        })
        .collect()
}

impl Layout {
    fn gaps_across(&self, band: Band) -> Vec<Gap> {
        let edge = self.size.width - HUD_GAP_PX;
        let mut covering: Vec<&ScreenRect> = self
            .blocks
            .iter()
            .filter(|block| block.top < band.bottom && block.bottom > band.top)
            .collect();
        covering.sort_by(|one, other| one.left.total_cmp(&other.left));
        let mut gaps = Vec::new();
        let mut left = HUD_GAP_PX;
        for block in covering {
            if block.left > left {
                gaps.push(Gap {
                    left,
                    right: block.left.min(edge),
                });
            }
            left = left.max(block.right);
        }
        gaps.push(Gap { left, right: edge });
        gaps.retain(|gap| gap.right > gap.left);
        gaps
    }

    fn largest_area(&self, pick: Pick) -> Option<ScreenRect> {
        let areas = self.bands.iter().filter_map(|band| {
            let gap = pick(&self.gaps_across(*band), self.size.width / 2.0)?;
            Some(ScreenRect {
                left: gap.left,
                top: band.top,
                right: gap.right,
                bottom: band.bottom,
            })
        });
        best_by(areas, ScreenRect::room)
    }
}

fn clear_of(panels: &[ScreenRect], size: Size) -> Option<ScreenRect> {
    let blocks: Vec<ScreenRect> = panels.iter().map(|panel| panel.grown(HUD_GAP_PX)).collect();
    let layout = Layout {
        bands: bands_between(&blocks, size),
        blocks,
        size,
    };
    let centred = layout.largest_area(centred_gap);
    let open = layout.largest_area(widest_gap);
    let is_wide = |centred: &ScreenRect| {
        open.as_ref()
            .is_none_or(|open| centred.room() >= CENTRED_SHARE * open.room())
    };
    centred.filter(is_wide).or(open)
}

pub(super) fn phone_area(panels: &[ScreenRect], size: Size) -> ScreenRect {
    let is_roomy = |clear: &ScreenRect| {
        clear.width() >= size.width * LEAST_CLEAR_SHARE
            && clear.height() >= size.height * LEAST_CLEAR_SHARE
    };
    clear_of(panels, size)
        .filter(is_roomy)
        .unwrap_or(ScreenRect {
            left: size.width * 0.06,
            top: size.height * 0.24,
            right: size.width * 0.94,
            bottom: size.height * 0.86,
        })
}
