use core::f64::consts::FRAC_1_SQRT_2;

use domain::square::Square;

use crate::{
    maths::{floor, whole},
    stage::Point,
};

const SQUARE_PX: f64 = 70.0;
const HALF_W: f64 = SQUARE_PX * FRAC_1_SQRT_2;
const HALF_H: f64 = HALF_W / 2.0;
pub const UP_PER_METRE: f64 = -21.650_635_094_610_966;
pub const TILE_WIDTH: f64 = 2.0 * HALF_W;
pub const TILE_HEIGHT: f64 = 2.0 * HALF_H;

#[must_use]
pub const fn grid_point_to_pixel(x: f64, y: f64) -> Point {
    Point::new((x - y) * HALF_W, (x + y) * HALF_H)
}

#[must_use]
pub fn grid_to_pixel(square: Square) -> Point {
    grid_point_to_pixel(f64::from(square.x) + 0.5, f64::from(square.y) + 0.5)
}

#[must_use]
pub fn pixel_to_grid(at: Point) -> Square {
    let (across, down) = (at.x / HALF_W, at.y / HALF_H);
    Square::of(
        whole(floor(f64::midpoint(across, down))),
        whole(floor((down - across) / 2.0)),
    )
}

#[must_use]
pub fn square_corners(square: Square, inset: f64) -> [Point; 4] {
    let (x, y) = (f64::from(square.x), f64::from(square.y));
    let (near, far) = (inset, 1.0 - inset);
    [(near, near), (far, near), (far, far), (near, far)]
        .map(|(dx, dy)| grid_point_to_pixel(x + dx, y + dy))
}
