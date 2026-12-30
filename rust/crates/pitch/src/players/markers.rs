use crate::{
    iso::grid_point_to_pixel,
    stage::{Font, Node, Paint, Point, Size, Stage, Stroke, TextStyle},
};

const TILE: Point = grid_point_to_pixel(1.0, 0.0);
const TILE_SIZE: f64 = 0.9;
const RING: Size = Size::new(66.0, 30.0);
const SELECTED: u32 = 0x00ff_ff00;
const REMOTE: u32 = 0x00ff_3b30;
const TURN: u32 = 0x00ff_ffff;
const CARRIER: u32 = 0x00ff_c83a;
const WHITE: u32 = 0x00ff_ffff;
const FROG_LINE: u32 = 0x0014_532d;

pub(crate) struct Rings {
    pub carrier: Node,
    pub turn: Node,
    pub selection: Node,
    pub remote_selection: Node,
}

pub(crate) struct Markers {
    pub distracted: Node,
    pub frog: Node,
    pub carrier_badge: Node,
    pub stunned: Node,
}

#[must_use]
pub fn tile_outline(stage: &Stage, parent: Node, color: u32) -> Node {
    let (across, down) = (TILE.x * TILE_SIZE, TILE.y * TILE_SIZE);
    let corners = [
        Point::new(across, 0.0),
        Point::new(across * 2.0, down),
        Point::new(across, down * 2.0),
        Point::new(0.0, down),
    ];
    let tile = stage.polygon(parent, &corners);
    stage.set_stroke_style(tile, Stroke::new(3.0, color, 0.95));
    tile
}

fn ring(stage: &Stage, parent: Node, (grown, stroke): (f64, Stroke)) -> Node {
    let size = Size::new(RING.width + grown, RING.height + grown / 2.0);
    let ring = stage.ellipse(parent, size);
    stage.set_stroke_style(ring, stroke);
    stage.set_visible(ring, false);
    ring
}

impl Rings {
    #[must_use]
    pub(crate) fn new(stage: &Stage, owner: Node) -> Self {
        let shadow = stage.ellipse(owner, Size::new(44.0, 18.0));
        stage.set_fill_style(shadow, 0, 0.35);
        let carrier = tile_outline(stage, owner, CARRIER);
        stage.set_scale(carrier, 0.75);
        stage.set_visible(carrier, false);
        let turn = tile_outline(stage, owner, TURN);
        stage.set_visible(turn, false);
        Self {
            carrier,
            turn,
            selection: ring(stage, owner, (6.0, Stroke::new(4.0, SELECTED, 1.0))),
            remote_selection: ring(stage, owner, (14.0, Stroke::new(3.0, REMOTE, 1.0))),
        }
    }
}

fn hidden_marker(stage: &Stage, owner: Node) -> Node {
    let marker = stage.container(owner);
    stage.set_visible(marker, false);
    marker
}

fn distracted(stage: &Stage, owner: Node) -> Node {
    let marker = hidden_marker(stage, owner);
    let swirl = stage.circle(marker, 8.0);
    stage.set_fill_style(swirl, 0x009b_59b6, 1.0);
    stage.set_stroke_style(swirl, Stroke::new(2.0, WHITE, 1.0));
    let dizzy = stage.graphics(marker);
    stage.draw(dizzy, |pen| {
        pen.line_style(1.5, WHITE, 1.0);
        pen.stroke_circle((-2.0, -1.0), 2.5);
        pen.stroke_circle((3.0, 1.0), 2.0);
    });
    marker
}

fn frog(stage: &Stage, owner: Node) -> Node {
    let marker = hidden_marker(stage, owner);
    let face = stage.ellipse(marker, Size::new(22.0, 15.0));
    stage.set_fill_style(face, 0x004a_de80, 1.0);
    stage.set_stroke_style(face, Stroke::new(2.0, FROG_LINE, 1.0));
    for x in [-6.0, 6.0] {
        let eye = stage.circle(marker, 4.0);
        stage.set_position(eye, x, -6.0);
        stage.set_fill_style(eye, WHITE, 1.0);
        stage.set_stroke_style(eye, Stroke::new(1.0, FROG_LINE, 1.0));
        let pupil = stage.circle(marker, 1.6);
        stage.set_position(pupil, x, -6.0);
        stage.set_fill_style(pupil, 0x0011_1111, 1.0);
    }
    marker
}

fn carrier_badge(stage: &Stage, owner: Node) -> Node {
    let marker = hidden_marker(stage, owner);
    let disc = stage.rectangle(marker, Size::new(21.0, 17.0));
    stage.set_fill_style(disc, 0x0014_0c08, 0.85);
    stage.set_stroke_style(disc, Stroke::new(2.0, CARRIER, 1.0));
    let leather = stage.ellipse(marker, Size::new(13.0, 8.0));
    stage.set_fill_style(leather, 0x008b_4513, 1.0);
    stage.set_stroke_style(leather, Stroke::new(1.0, 0x002a_1408, 1.0));
    let laces = stage.graphics(marker);
    stage.draw(laces, |pen| {
        pen.line_style(1.2, WHITE, 1.0);
        pen.line_between((-3.5, 0.0), (3.5, 0.0));
        pen.line_between((-1.5, -1.8), (-1.5, 1.8));
        pen.line_between((1.5, -1.8), (1.5, 1.8));
    });
    marker
}

pub(crate) fn stars(stage: &Stage, owner: Node, letters: &str) -> Node {
    let style = TextStyle {
        font: Font {
            size: 13.0,
            ..Font::default()
        },
        paint: Paint::solid(0x00ff_d84a),
        stroke: Some(Stroke::new(3.0, 0, 1.0)),
        ..TextStyle::default()
    };
    let stars = stage.text(owner, letters, &style);
    stage.set_origin(stars, 0.5, 0.5);
    stars
}

fn stunned(stage: &Stage, owner: Node) -> Node {
    let stars = stars(stage, owner, "★ ★");
    stage.set_position(stars, 0.0, -26.0);
    stage.set_visible(stars, false);
    stars
}

impl Markers {
    #[must_use]
    pub(crate) fn new(stage: &Stage, owner: Node) -> Self {
        Self {
            distracted: distracted(stage, owner),
            frog: frog(stage, owner),
            carrier_badge: carrier_badge(stage, owner),
            stunned: stunned(stage, owner),
        }
    }

    pub(crate) fn move_to_head(&self, stage: &Stage, head_y: f64) {
        stage.set_y(self.distracted, head_y - 12.0);
        stage.set_y(self.frog, head_y + 4.0);
        stage.set_y(self.carrier_badge, head_y - 18.0);
    }
}
