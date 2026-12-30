use alloc::{borrow::ToOwned as _, format, string::String, vec::Vec};
use core::f64::consts::PI;

use crate::stage::{
    Arc, Font, Node, Paint, Point, Size, Stage, TextStyle, Weight,
};

pub(super) const TAG_COLOR: u32 = 0x00ff_f3b0;

const REROLL_GREEN: u32 = 0x004f_b35c;
const PLATE: Paint = Paint::new(0x0016_130f, 0.9);
const ICON_SIZE: f64 = 24.0;
const ICON_SCALE: f64 = 0.5;
const ICON_GAP: f64 = 2.0;
const PART_GAP: f64 = 9.0;
const PAD: Size = Size::new(5.0, 1.0);
const DEGREE: f64 = PI / 180.0;

#[derive(Clone, Debug)]
pub(super) struct TagPart {
    pub(super) base: String,
    pub(super) can_reroll: bool,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(super) enum Hangs {
    Above,
    Below,
}

pub(super) struct RollTag {
    pub(super) lines: Vec<Vec<TagPart>>,
    pub(super) hangs: Hangs,
    pub(super) alpha: f64,
}

struct Row {
    items: Vec<(Node, f64)>,
    size: Size,
}

pub(super) fn tag_style(color: u32) -> TextStyle {
    TextStyle {
        font: Font {
            family: "Arial, sans-serif".to_owned(),
            size: 22.0,
            weight: Weight::Bold,
        },
        paint: Paint::solid(color),
        resolution: 2.0,
        ..TextStyle::default()
    }
}

fn reroll_icon(stage: &Stage, parent: Node) -> Node {
    let holder = stage.container(parent);
    let icon = stage.graphics(holder);
    stage.set_scale(icon, ICON_SCALE);
    stage.set_position(icon, -ICON_SIZE / 2.0, -ICON_SIZE / 2.0);
    stage.draw(icon, |pen| {
        pen.line_style(5.2, REROLL_GREEN, 1.0);
        pen.begin_path();
        pen.arc(Arc {
            centre: Point::new(ICON_SIZE, ICON_SIZE),
            radius: 14.8,
            from: 335.0 * DEGREE,
            to: 277.0 * DEGREE,
        });
        pen.stroke_path();
        pen.fill_style(REROLL_GREEN, 1.0);
        pen.fill_triangle([
            Point::new(34.4, 11.46),
            Point::new(26.98, 2.02),
            Point::new(23.26, 15.94),
        ]);
    });
    holder
}

fn lay_out(stage: &Stage, tag: Node, line: &[TagPart]) -> Row {
    let mut row = Row {
        items: Vec::new(),
        size: Size::default(),
    };
    for (index, part) in line.iter().enumerate() {
        if index > 0 {
            row.size.width += PART_GAP;
        }
        let ending = if part.can_reroll { "" } else { "+" };
        let text = format!("{}{ending}", part.base);
        let text = stage.text(tag, &text, &tag_style(TAG_COLOR));
        stage.set_origin(text, 0.0, 0.5);
        row.items.push((text, row.size.width));
        let size = stage.size_of(text);
        row.size.width += size.width;
        row.size.height = row.size.height.max(size.height);
        if part.can_reroll {
            let middle = row.size.width + ICON_GAP + ICON_SIZE / 2.0;
            row.items.push((reroll_icon(stage, tag), middle));
            row.size.width += ICON_GAP + ICON_SIZE;
        }
    }
    row
}

pub(super) fn draw_roll_tag(stage: &Stage, parent: Node, (at, spec): (Point, &RollTag)) -> Node {
    let tag = stage.container(parent);
    stage.set_position(tag, at.x, at.y);
    stage.set_alpha(tag, spec.alpha);
    let plate = stage.graphics(tag);
    let rows: Vec<Row> = spec
        .lines
        .iter()
        .map(|line| lay_out(stage, tag, line))
        .collect();
    let widest = rows.iter().map(|row| row.size.width).fold(0.0, f64::max);
    let tallest: f64 = rows.iter().map(|row| row.size.height).sum();
    let size = Size::new(widest + 2.0 * PAD.width, tallest + 2.0 * PAD.height);
    let top = match spec.hangs {
        Hangs::Above => -size.height,
        Hangs::Below => 0.0,
    };
    stage.draw(plate, |pen| {
        pen.fill_style(PLATE.color, PLATE.alpha);
        pen.fill_rect(crate::stage::Rect::new(
            Point::new(-size.width / 2.0, top),
            size,
        ));
    });
    let mut y = top + PAD.height;
    for row in rows {
        for (item, x) in row.items {
            stage.set_position(item, x - row.size.width / 2.0, y + row.size.height / 2.0);
        }
        y += row.size.height;
    }
    tag
}
