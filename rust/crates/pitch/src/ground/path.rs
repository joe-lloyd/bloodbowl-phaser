use alloc::{format, vec, vec::Vec};

use domain::square::Square;

use crate::iso::{TILE_HEIGHT, grid_to_pixel};
use super::{
    arcs::{Dashes, JumpArc, between, toward},
    diamond::diamond,
    layers::Layer,
    pitch::Pitch,
    roll_tag::{Hangs, RollTag, TagPart, draw_roll_tag},
};
use crate::stage::{Paint, Pen, Point, Stroke};

const WHITE: u32 = 0x00ff_ffff;
const RUSH_LINE: u32 = 0x00ff_ff00;
const RUSH_DOT: u32 = 0x00ff_d24b;
const DODGE_DOT: u32 = 0x00ff_7455;
const DOT_EDGE: Stroke = Stroke::new(2.0, 0x0009_131a, 1.0);
const JUMP_COST: i32 = 2;
const RUSH_TAG_RISE: f64 = TILE_HEIGHT * 1.3;
const TAG_DROP: f64 = 8.0;
const LEG_ALPHA: f64 = 0.8;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum RollKind {
    Dodge,
    Jump,
    Rush,
    Barricade,
    Pickup,
    SecureBall,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct RouteRoll {
    pub kind: RollKind,
    pub square: Square,
    pub target: i32,
    pub can_reroll: bool,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct RouteStep {
    pub square: Square,
    pub over: Option<Square>,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct JumpLanding {
    pub square: Square,
    pub rolls: Vec<RouteRoll>,
}

pub struct JumpFan {
    pub from: Square,
    pub landings: Vec<JumpLanding>,
    pub hovered: Option<Square>,
}

const fn letter(kind: RollKind) -> char {
    match kind {
        RollKind::Dodge => 'D',
        RollKind::Jump => 'J',
        RollKind::Rush => 'R',
        RollKind::Barricade => 'B',
        RollKind::Pickup => 'P',
        RollKind::SecureBall => 'S',
    }
}

const fn dot_color(roll: Option<RollKind>) -> u32 {
    match roll {
        Some(RollKind::Rush) => RUSH_DOT,
        Some(RollKind::Dodge) => DODGE_DOT,
        Some(
            RollKind::Jump | RollKind::Barricade | RollKind::Pickup | RollKind::SecureBall,
        )
        | None => WHITE,
    }
}

fn roll_part(roll: RouteRoll) -> TagPart {
    TagPart {
        base: format!("{} {}", letter(roll.kind), roll.target),
        can_reroll: roll.can_reroll,
    }
}

fn stroke_leg(pen: &mut Pen, (from, to): (Square, Square), color: u32) {
    let (from, to) = (grid_to_pixel(from), grid_to_pixel(to));
    pen.line_style(4.0, color, LEG_ALPHA);
    pen.begin_path();
    pen.move_to(from);
    pen.line_to(to);
    pen.stroke_path();
    let (way, at) = (toward(from, to), between(from, to, 0.5));
    pen.fill_style(color, 1.0);
    pen.fill_triangle([
        Point::new(at.x + 7.0 * way.x, at.y + 7.0 * way.y),
        Point::new(
            at.x - 5.0 * way.x + 6.0 * way.y,
            at.y - 5.0 * way.y - 6.0 * way.x,
        ),
        Point::new(
            at.x - 5.0 * way.x - 6.0 * way.y,
            at.y - 5.0 * way.y + 6.0 * way.x,
        ),
    ]);
}

fn stroke_route(pen: &mut Pen, path: &[RouteStep], movement_left: i32) {
    let mut squares = 0;
    for (previous, step) in path.iter().zip(path.iter().skip(1)) {
        squares += step.over.map_or(1, |_| JUMP_COST);
        let color = if squares > movement_left {
            RUSH_LINE
        } else {
            WHITE
        };
        if step.over.is_none() {
            stroke_leg(pen, (previous.square, step.square), color);
            continue;
        }
        let dashes = Dashes {
            color,
            width: 5.0,
            alpha: 0.95,
        };
        JumpArc::new(previous.square, step.square).stroke(pen, dashes);
    }
}

impl Pitch {
    fn tag(&self, at: Point, tag: &RollTag) {
        let node = draw_roll_tag(self.stage(), self.readout(), (at, tag));
        self.layers().add(Layer::PathRollLabel, node);
    }

    fn tag_under(&self, square: Square, (rolls, alpha): (&[RouteRoll], f64)) {
        let line: Vec<TagPart> = rolls.iter().copied().map(roll_part).collect();
        if line.is_empty() {
            return;
        }
        let at = grid_to_pixel(square);
        let tag = RollTag {
            lines: vec![line],
            hangs: Hangs::Below,
            alpha,
        };
        self.tag(Point::new(at.x, at.y + TAG_DROP), &tag);
    }

    pub fn draw_movement_path(
        &self,
        path: &[RouteStep],
        rolls: &[RouteRoll],
        movement_left: i32,
    ) {
        self.clear_path();
        if path.is_empty() {
            return;
        }
        let line = self.stage().graphics(self.readout());
        self.layers().add(Layer::PathLine, line);
        self.stage()
            .draw(line, |pen| stroke_route(pen, path, movement_left));
        for step in path {
            self.movement_dot(step.square, rolls);
        }
        let dodges = rolls.iter().filter(|roll| roll.kind == RollKind::Dodge);
        self.draw_dodge_risks(dodges.map(|roll| roll.square));
    }

    fn movement_dot(&self, square: Square, rolls: &[RouteRoll]) {
        let here = rolls.iter().filter(|roll| roll.square == square);
        let here: Vec<RouteRoll> = here.copied().collect();
        if let Some(centre) = self.centre_of(square) {
            let inset = if here.is_empty() { 0.42 } else { 0.39 };
            let color = dot_color(here.first().map(|roll| roll.kind));
            let fill = Paint::new(color, 1.0);
            let dot = diamond(self.stage(), self.readout(), (1.0 - 2.0 * inset, fill));
            self.stage().set_position(dot, centre.x, centre.y);
            self.stage().set_stroke_style(dot, DOT_EDGE);
            self.layers().add(Layer::PathDot, dot);
        }
        self.tag_under(square, (&here, 1.0));
    }

    pub fn draw_jump_targets(&self, fan: &JumpFan) {
        let picked = fan
            .landings
            .iter()
            .find(|landing| Some(landing.square) == fan.hovered);
        let is_picked = |landing: &JumpLanding| {
            picked.is_some_and(|picked| picked.square == landing.square)
        };
        let quiet = self.stage().graphics(self.readout());
        self.layers().add(Layer::PathLine, quiet);
        for landing in &fan.landings {
            let alpha = if is_picked(landing) { 0.28 } else { 0.1 };
            let fill = Paint::new(WHITE, alpha);
            self.mark(Layer::PathDot, landing.square, (0.1, fill));
        }
        let alpha = if picked.is_some() { 0.3 } else { 0.85 };
        let dashes = Dashes {
            color: WHITE,
            width: 4.0,
            alpha,
        };
        self.stage().draw(quiet, |pen| {
            for landing in fan.landings.iter().filter(|landing| !is_picked(landing)) {
                JumpArc::new(fan.from, landing.square).stroke(pen, dashes);
            }
        });
        if let Some(picked) = picked {
            let march = self.stage().graphics(self.readout());
            self.layers().add(Layer::PathLine, march);
            JumpArc::new(fan.from, picked.square).march(self.show(), march);
        }
        self.tag_jump_rolls(fan, picked);
    }

    fn tag_jump_rolls(&self, fan: &JumpFan, picked: Option<&JumpLanding>) {
        let first = fan.landings.first();
        let rushes = first.into_iter().flat_map(|landing| &landing.rolls);
        let rushes = rushes.filter(|roll| roll.kind == RollKind::Rush);
        let lines: Vec<Vec<TagPart>> = rushes.map(|roll| vec![roll_part(*roll)]).collect();
        if !lines.is_empty() {
            let foot = grid_to_pixel(fan.from);
            let tag = RollTag {
                lines,
                hangs: Hangs::Above,
                alpha: 1.0,
            };
            self.tag(Point::new(foot.x, foot.y - RUSH_TAG_RISE), &tag);
        }
        for landing in &fan.landings {
            let rolls = landing.rolls.iter();
            let rolls = rolls.filter(|roll| roll.kind != RollKind::Rush);
            let rolls: Vec<RouteRoll> = rolls.copied().collect();
            let is_quiet = picked.is_some_and(|picked| picked.square != landing.square);
            self.tag_under(landing.square, (&rolls, if is_quiet { 0.4 } else { 1.0 }));
        }
    }

    pub fn clear_path(&self) {
        self.set_path_behind_players(false);
        for layer in [
            Layer::PathDot,
            Layer::PathLine,
            Layer::PathRollLabel,
            Layer::DodgeRisk,
        ] {
            self.clear_layer(layer);
        }
    }
}
