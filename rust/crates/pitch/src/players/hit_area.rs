use crate::{
    ground::iso::grid_point_to_pixel,
    stage::{HitArea, Point, Rect, Size},
};

const HALF_TILE: Point = grid_point_to_pixel(1.0, 0.0);

pub const PLAYER_HIT_AREA: HitArea =
    HitArea::Rect(Rect::new(Point::new(-28.0, -70.0), Size::new(56.0, 82.0)));

pub const SQUARE_HIT_AREA: HitArea = HitArea::Diamond(Rect::new(
    Point::new(-HALF_TILE.x, -HALF_TILE.y),
    Size::new(HALF_TILE.x * 2.0, HALF_TILE.y * 2.0),
));

pub const NO_HIT_AREA: HitArea =
    HitArea::Rect(Rect::new(Point::new(0.0, 0.0), Size::new(-1.0, -1.0)));
