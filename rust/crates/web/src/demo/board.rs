use std::f64::consts::{FRAC_1_SQRT_2, TAU};

use pitch::{
    maths::{cos, sin},
    stage::{
        Arc, Node, Paint, Pen, Point, Rect, Shadow, Size, Stage, Star, Stroke, TextStyle, Weight,
    },
};

pub(super) const COLUMNS: u8 = 20;
pub(super) const ROWS: u8 = 11;
const HALF_WIDTH: f64 = 70.0 * FRAC_1_SQRT_2;
const HALF_HEIGHT: f64 = HALF_WIDTH / 2.0;
const GRASS: [u32; 2] = [0x002f_6b3a, 0x0035_7541];
const LINE: u32 = 0x00f1_e8d0;
const GOLD: u32 = 0x00f5_c542;
const RED: u32 = 0x00e0_453a;
const INK: u32 = 0x000c_0d10;
pub(super) const WHITE: u32 = 0x00ff_ffff;

pub(super) const fn corner(x: f64, y: f64) -> Point {
    Point::new((x - y) * HALF_WIDTH, (x + y) * HALF_HEIGHT)
}

pub(super) const fn square(x: f64, y: f64) -> Point {
    corner(x + 0.5, y + 0.5)
}

pub(super) fn diamond(share: f64) -> [Point; 4] {
    let (width, height) = (HALF_WIDTH * 2.0 * share, HALF_HEIGHT * 2.0 * share);
    [
        Point::new(width / 2.0, 0.0),
        Point::new(width, height / 2.0),
        Point::new(width / 2.0, height),
        Point::new(0.0, height / 2.0),
    ]
}

fn block(from: (f64, f64), to: (f64, f64)) -> [Point; 4] {
    [
        corner(from.0, from.1),
        corner(to.0, from.1),
        corner(to.0, to.1),
        corner(from.0, to.1),
    ]
}

fn draw_grass(pen: &mut Pen) {
    for column in 0..COLUMNS {
        for row in 0..ROWS {
            let color = GRASS.get(usize::from((column + row) % 2));
            let (x, y) = (f64::from(column), f64::from(row));
            pen.fill_style(color.copied().unwrap_or(LINE), 1.0);
            pen.fill_points(&block((x, y), (x + 1.0, y + 1.0)));
        }
    }
    let (columns, rows) = (f64::from(COLUMNS), f64::from(ROWS));
    pen.line_style(3.0, LINE, 0.85);
    pen.stroke_points(&block((0.0, 0.0), (columns, rows)));
    for x in [1.0, columns / 2.0, columns - 1.0] {
        pen.line_between(corner(x, 0.0), corner(x, rows));
    }
    pen.line_style(2.0, LINE, 0.5);
    pen.stroke_ellipse(corner(columns / 2.0, rows / 2.0), Size::new(120.0, 60.0));
}

pub(super) fn pitch(stage: &Stage) -> Node {
    let grass = stage.graphics(stage.world());
    stage.set_name(grass, "grass");
    stage.draw(grass, draw_grass);
    grass
}

pub(super) fn badge(stage: &Stage, parent: Node, at: Point) -> Node {
    let badge = stage.container(parent);
    stage.set_position(badge, at.x, at.y);
    let disc = stage.rectangle(badge, Size::new(21.0, 17.0));
    stage.set_fill_style(disc, 0x0014_0c08, 0.85);
    stage.set_stroke_style(disc, Stroke::new(2.0, GOLD, 1.0));
    let eye = stage.circle(badge, 4.0);
    stage.set_fill_style(eye, WHITE, 1.0);
    stage.set_stroke_style(eye, Stroke::new(1.0, INK, 1.0));
    badge
}

pub(super) fn target(stage: &Stage, parent: Node) -> Node {
    let face = stage.polygon(parent, &diamond(0.9));
    stage.set_fill_style(face, GOLD, 0.22);
    stage.set_stroke_style(face, Stroke::new(3.0, GOLD, 1.0));
    face
}

pub(super) fn spark(stage: &Stage, parent: Node) -> Node {
    let spark = stage.star(
        parent,
        Star {
            points: 5,
            inner: 10.0,
            outer: 26.0,
        },
    );
    stage.set_fill_style(spark, 0x00ff_cc33, 1.0);
    stage.set_stroke_style(spark, Stroke::new(2.0, 0x00ff_6600, 1.0));
    spark
}

fn draw_boxes(pen: &mut Pen) {
    let place = |x: f64| Rect::new(Point::new(x, -20.0), Size::new(50.0, 40.0));
    pen.fill_style(0x0010_2236, 1.0);
    pen.line_style(4.0, GOLD, 1.0);
    pen.fill_rounded_rect(place(0.0), 11.0);
    pen.stroke_rounded_rect(place(0.0), 11.0);
    pen.fill_rect(place(70.0));
    pen.stroke_rect(place(70.0));
    pen.fill_circle((165.0, 0.0), 22.0);
    pen.stroke_circle((165.0, 0.0), 22.0);
    pen.fill_ellipse((230.0, 0.0), Size::new(60.0, 30.0));
}

fn draw_paths(pen: &mut Pen) {
    pen.line_style(5.0, WHITE, 1.0);
    pen.begin_path();
    pen.arc(Arc {
        centre: Point::new(300.0, 0.0),
        radius: 18.0,
        from: TAU * 335.0 / 360.0,
        to: TAU * 277.0 / 360.0,
    });
    pen.stroke_path();
    pen.fill_style(RED, 1.0);
    pen.fill_triangle([
        Point::new(340.0, 18.0),
        Point::new(360.0, -20.0),
        Point::new(380.0, 18.0),
    ]);
    pen.begin_path();
    pen.move_to((400.0, -18.0));
    pen.line_to((440.0, 0.0));
    pen.line_to((400.0, 18.0));
    pen.line_to((412.0, 0.0));
    pen.close_path();
    pen.stroke_path();
    pen.fill_path();
}

pub(super) fn shapes(stage: &Stage) -> Node {
    let strip = stage.graphics(stage.world());
    let at = corner(4.0, 13.5);
    stage.set_position(strip, at.x, at.y);
    stage.draw(strip, |pen| {
        draw_boxes(pen);
        draw_paths(pen);
    });
    strip
}

pub(super) fn swirl(pen: &mut Pen, turn: f64) {
    pen.clear();
    for step in 0..8 {
        let angle = turn + TAU * f64::from(step) / 8.0;
        let at = |radius: f64| (cos(angle) * radius, sin(angle) * radius);
        pen.line_style(4.0, GOLD, f64::from(step + 1) / 8.0);
        pen.line_between(at(12.0), at(24.0));
    }
}

pub(super) fn style(size: f64, color: u32) -> TextStyle {
    let mut style = TextStyle {
        paint: Paint::solid(color),
        resolution: 2.0,
        ..TextStyle::default()
    };
    style.font.family = "Arial, sans-serif".into();
    style.font.size = size;
    style.font.weight = Weight::Bold;
    style
}

pub(super) fn tag_style() -> TextStyle {
    TextStyle {
        background: Some(Paint::new(0x0016_130f, 0.9)),
        padding: Size::new(5.0, 1.0),
        ..style(22.0, 0x00ff_f3b0)
    }
}

pub(super) fn callout_style() -> TextStyle {
    TextStyle {
        stroke: Some(Stroke::new(6.0, INK, 1.0)),
        shadow: Some(Shadow {
            offset: Point::new(0.0, 4.0),
            paint: Paint::solid(INK),
        }),
        ..style(36.0, GOLD)
    }
}
