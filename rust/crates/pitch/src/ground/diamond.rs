use crate::iso::{TILE_HEIGHT, TILE_WIDTH};
use crate::stage::{Node, Paint, Point, Stage};

pub(super) fn diamond(stage: &Stage, parent: Node, (size, fill): (f64, Paint)) -> Node {
    let (width, height) = (TILE_WIDTH * size, TILE_HEIGHT * size);
    let corners = [
        Point::new(width / 2.0, 0.0),
        Point::new(width, height / 2.0),
        Point::new(width / 2.0, height),
        Point::new(0.0, height / 2.0),
    ];
    let shape = stage.polygon(parent, &corners);
    stage.set_fill_style(shape, fill.color, fill.alpha);
    shape
}
