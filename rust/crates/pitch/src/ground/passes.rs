use alloc::format;
use domain::{rules::pass_range::PassType, square::Square};

use crate::iso::{grid_point_to_pixel, grid_to_pixel};
use super::{
    arcs::{between, toward},
    layers::Layer,
    pitch::Pitch,
    roll_tag::{TAG_COLOR, tag_style},
};
use crate::{
    maths::hypot,
    stage::{Paint, Pen, Point, Size, Stroke, TextStyle},
};

const COS_30: f64 = 0.866_025_403_784_438_6;
const SIN_30: f64 = 0.5;
const ARROW: f64 = 12.0;
const BAND_HALF: f64 = 0.875;
const TAG_PLATE: Paint = Paint::new(0x0016_130f, 230.0 / 255.0);
const TAG_PADDING: Size = Size::new(5.0, 1.0);
const INTERCEPT_COLOR: u32 = 0x00fc_a5a5;
const TOO_FAR: u32 = 0x00ff_ffff;
const HAND_OFF: u32 = 0x0022_c55e;

const fn pass_color(kind: PassType) -> u32 {
    match kind {
        PassType::QuickPass => 0x0000_ff00,
        PassType::ShortPass => 0x00ff_ff00,
        PassType::LongPass => 0x00ff_8800,
        PassType::LongBomb => 0x00ff_0000,
    }
}

fn draw_arrow(pen: &mut Pen, (from, to): (Point, Point)) {
    let way = toward(from, to);
    let wing = |turn: f64| {
        Point::new(
            to.x - ARROW * (way.x * COS_30 + turn * way.y * SIN_30),
            to.y - ARROW * (way.y * COS_30 - turn * way.x * SIN_30),
        )
    };
    pen.fill_triangle([to, wing(1.0), wing(-1.0)]);
}

fn plate_style(color: u32) -> TextStyle {
    TextStyle {
        background: Some(TAG_PLATE),
        padding: TAG_PADDING,
        ..tag_style(color)
    }
}

impl Pitch {
    fn plate(&self, (layer, text): (Layer, &str), (at, origin): (Point, f64), color: u32) {
        let tag = self
            .stage()
            .text(self.readout(), text, &plate_style(color));
        self.stage().set_origin(tag, 0.5, origin);
        self.stage().set_position(tag, at.x, at.y);
        self.layers().add(layer, tag);
    }

    pub fn draw_pass_zones(&self, zones: impl IntoIterator<Item = (Square, PassType)>) {
        self.clear_layer(Layer::PassZone);
        for (square, kind) in zones {
            let fill = Paint::new(pass_color(kind), 0.15);
            self.mark(Layer::PassZone, square, (0.0, fill));
        }
    }

    pub fn draw_pass_line(&self, from: Square, to: Square, kind: Option<PassType>) {
        self.clear_layer(Layer::PassLine);
        self.clear_layer(Layer::PassRangeLabel);
        let (from, to) = (grid_to_pixel(from), grid_to_pixel(to));
        let color = kind.map_or(TOO_FAR, pass_color);
        let range = kind.map_or("Out of Range", PassType::word);
        let line = self.stage().graphics(self.readout());
        self.stage().set_depth(line, -1.0);
        self.layers().add(Layer::PassLine, line);
        self.stage().draw(line, |pen| {
            pen.line_style(3.0, color, 0.8);
            pen.begin_path();
            pen.move_to(from);
            pen.line_to(to);
            pen.stroke_path();
            pen.fill_style(color, 0.8);
            draw_arrow(pen, (from, to));
        });
        let middle = between(from, to, 0.5);
        let at = Point::new(middle.x, middle.y - 6.0);
        let label = (Layer::PassRangeLabel, range);
        self.plate(label, (at, 1.0), TAG_COLOR);
    }

    pub fn draw_intercept_zone(
        &self,
        (from, to): (Square, Square),
        zone: &[Square],
        threats: &[Square],
    ) {
        self.clear_layer(Layer::PassIntercept);
        self.draw_intercept_band(from, to);
        for square in zone {
            let fill = Paint::new(0x00ff_5555, 0.22);
            self.mark(Layer::PassIntercept, *square, (0.0, fill));
        }
        for square in threats {
            let fill = Paint::new(0x00ff_0000, 0.45);
            let shape = self.mark(Layer::PassIntercept, *square, (0.0, fill));
            self.outline(shape, Stroke::new(3.0, 0x00ff_3333, 1.0));
        }
    }

    fn draw_intercept_band(&self, from: Square, to: Square) {
        let middle = |square: Square| {
            Point::new(f64::from(square.x) + 0.5, f64::from(square.y) + 0.5)
        };
        let (from, to) = (middle(from), middle(to));
        if hypot(to.x - from.x, to.y - from.y) <= 0.0 {
            return;
        }
        let way = toward(from, to);
        let side = Point::new(-way.y * BAND_HALF, way.x * BAND_HALF);
        let corners = [(from, 1.0), (to, 1.0), (to, -1.0), (from, -1.0)];
        let corners = corners.map(|(at, turn)| {
            grid_point_to_pixel(at.x + side.x * turn, at.y + side.y * turn)
        });
        let band = self.stage().graphics(self.container());
        self.layers().add(Layer::PassIntercept, band);
        self.stage().draw(band, |pen| {
            pen.fill_style(0x00ff_0000, 0.12);
            pen.fill_points(&corners);
        });
    }

    pub fn draw_interception_rolls(&self, rolls: &[(Square, i32)]) {
        self.clear_layer(Layer::InterceptRollLabel);
        for (square, target) in rolls {
            let at = grid_to_pixel(*square);
            let at = Point::new(at.x, at.y + 8.0);
            let text = format!("I {target}+");
            let label = (Layer::InterceptRollLabel, text.as_str());
            self.plate(label, (at, 0.0), INTERCEPT_COLOR);
        }
    }

    pub fn draw_handoff_targets(&self, targets: &[Square]) {
        self.clear_layer(Layer::HandoffTarget);
        for square in targets {
            let fill = Paint::new(HAND_OFF, 0.35);
            let shape = self.mark(Layer::HandoffTarget, *square, (0.04, fill));
            self.outline(shape, Stroke::new(2.0, HAND_OFF, 0.9));
        }
    }

    pub fn clear_pass_visualization(&self) {
        for layer in [
            Layer::PassZone,
            Layer::PassLine,
            Layer::PassIntercept,
            Layer::HandoffTarget,
            Layer::PassRangeLabel,
            Layer::InterceptRollLabel,
        ] {
            self.clear_layer(layer);
        }
    }
}
