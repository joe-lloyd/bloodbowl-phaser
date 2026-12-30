use alloc::{rc::Rc, vec, vec::Vec};
use core::cell::RefCell;

use domain::{
    square::Square,
    variants::{Frame, Span},
};

use super::{
    diamond::diamond,
    layers::{Layer, Layers},
    target_tile::{Leave, TargetTile, Tone},
};
use crate::{
    iso::{
        TILE_HEIGHT, TILE_WIDTH, grid_point_to_pixel, grid_to_pixel, pixel_to_grid, square_corners,
    },
    show::Show,
    stage::{Ease, Node, Paint, Pen, Point, Prop, Repeat, Size, Stage, Stroke, Tween},
};

const PITCH_DEPTH: f64 = 5.0;
const READOUT_DEPTH: f64 = 50_000.0;
const HATCH_INSET: f64 = 0.14;
const HOVER: Paint = Paint::new(0x00ff_ffff, 0.08);
const TARGET_HOVER: Paint = Paint::new(0x00ff_c14c, 0.2);
const ZONE: u32 = 0x0000_ff00;

type Targets = RefCell<Vec<(Square, TargetTile)>>;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Focus {
    Square,
    Target,
}

pub struct Pitch {
    show: Show,
    container: Node,
    readout: Node,
    layers: Layers,
    ball_target: Targets,
    coach_targets: Targets,
    cols: i8,
    rows: i8,
}

struct LocalBlock {
    along: Span,
    across: Span,
}

fn block_corners(frame: Frame, block: &LocalBlock) -> [Point; 4] {
    let (from, to) = frame.block_of(block.along, block.across);
    let (left, top) = (f64::from(from.x), f64::from(from.y));
    let (right, bottom) = (f64::from(to.x) + 1.0, f64::from(to.y) + 1.0);
    [(left, top), (right, top), (right, bottom), (left, bottom)]
        .map(|(x, y)| grid_point_to_pixel(x, y))
}

fn draw_trapdoor(pen: &mut Pen, square: Square) {
    let corners = square_corners(square, HATCH_INSET);
    let (x, y) = (f64::from(square.x), f64::from(square.y));
    pen.fill_style(0x003b_2a1a, 0.85);
    pen.fill_points(&corners);
    pen.line_style(2.0, 0x001f_150c, 0.9);
    for plank in 1..4 {
        let down = HATCH_INSET + 0.72 * f64::from(plank) / 4.0;
        let from = grid_point_to_pixel(x + HATCH_INSET, y + down);
        let to = grid_point_to_pixel(x + 1.0 - HATCH_INSET, y + down);
        pen.line_between(from, to);
    }
    pen.line_style(3.0, 0x00f1_e8d0, 0.85);
    pen.stroke_points(&corners);
    let ring = Size::new(TILE_WIDTH * 0.18, TILE_HEIGHT * 0.18);
    pen.stroke_ellipse(grid_to_pixel(square), ring);
}

impl Pitch {
    #[must_use]
    pub fn new(show: &Show) -> Rc<Self> {
        let stage = show.stage();
        let layout = show.live().format.layout;
        let container = stage.container(stage.world());
        stage.set_depth(container, PITCH_DEPTH);
        let readout = stage.container(stage.world());
        stage.set_depth(readout, READOUT_DEPTH);
        let trapdoors = stage.graphics(container);
        stage.draw(trapdoors, |pen| {
            for square in layout.trapdoors {
                if layout.is_inside(*square) {
                    draw_trapdoor(pen, *square);
                }
            }
        });
        Rc::new(Self {
            show: show.clone(),
            container,
            readout,
            layers: Layers::default(),
            ball_target: Targets::default(),
            coach_targets: Targets::default(),
            cols: layout.cols,
            rows: layout.rows,
        })
    }

    pub(super) const fn show(&self) -> &Show {
        &self.show
    }

    pub(super) fn stage(&self) -> &Stage {
        self.show.stage()
    }

    pub(super) const fn container(&self) -> Node {
        self.container
    }

    pub(super) const fn readout(&self) -> Node {
        self.readout
    }

    pub(super) const fn layers(&self) -> &Layers {
        &self.layers
    }

    fn is_on_pitch(&self, square: Square) -> bool {
        self.show.live().format.layout.is_inside(square)
    }

    pub(super) fn centre_of(&self, square: Square) -> Option<Point> {
        self.is_on_pitch(square).then(|| grid_to_pixel(square))
    }

    fn mark_anywhere(&self, layer: Layer, square: Square, (inset, fill): (f64, Paint)) -> Node {
        let shape = diamond(self.stage(), self.container, (1.0 - 2.0 * inset, fill));
        let centre = grid_to_pixel(square);
        self.stage().set_position(shape, centre.x, centre.y);
        self.layers.add(layer, shape);
        shape
    }

    pub(super) fn mark(&self, layer: Layer, square: Square, style: (f64, Paint)) -> Option<Node> {
        self.is_on_pitch(square)
            .then(|| self.mark_anywhere(layer, square, style))
    }

    pub(super) fn outline(&self, shape: Option<Node>, stroke: Stroke) {
        if let Some(shape) = shape {
            self.stage().set_stroke_style(shape, stroke);
        }
    }

    pub fn highlight_square(&self, square: Square, color: u32) -> Option<Node> {
        let fill = Paint::new(color, 0.5);
        self.mark(Layer::Highlight, square, (0.04, fill))
    }

    pub(crate) fn highlight_target(&self, square: Square, color: u32) {
        self.mark(Layer::BiteTarget, square, (0.04, Paint::new(color, 0.5)));
    }

    pub fn highlight_crowd_square(&self, square: Square, color: u32) -> Option<Node> {
        let fill = Paint::new(color, 0.5);
        (self.is_on_pitch(square) || self.is_crowd_square(square))
            .then(|| self.mark_anywhere(Layer::Highlight, square, (0.04, fill)))
    }

    fn draw_targets(&self, targets: &Targets, (squares, tone): (&[Square], Tone)) {
        let squares = squares.iter().filter(|square| self.is_on_pitch(**square));
        let tiles = squares.map(|square| {
            let tile = TargetTile::draw(&self.show, self.container, (*square, tone));
            (*square, tile)
        });
        let tiles = tiles.collect();
        targets.replace(tiles);
    }

    fn clear_targets(&self, targets: &Targets, (at, leave): (Option<Square>, Leave)) {
        let leaving: Vec<(Square, TargetTile)> = targets
            .borrow_mut()
            .extract_if(.., |(square, _)| at.is_none_or(|at| *square == at))
            .collect();
        for (_, tile) in leaving {
            tile.leave(&self.show, leave);
        }
    }

    pub fn mark_ball_landing(&self, square: Square) {
        self.clear_ball_landing(Leave::Faded);
        self.draw_targets(&self.ball_target, (&[square], Tone::Ball));
    }

    pub fn clear_ball_landing(&self, leave: Leave) {
        self.clear_targets(&self.ball_target, (None, leave));
    }

    pub fn mark_other_coach_target(&self, tone: Tone, squares: &[Square]) {
        self.clear_other_coach_target(Leave::Faded);
        self.draw_targets(&self.coach_targets, (squares, tone));
    }

    pub fn clear_other_coach_target(&self, leave: Leave) {
        self.clear_targets(&self.coach_targets, (None, leave));
    }

    pub fn clear_other_coach_target_at(&self, square: Square) {
        self.clear_targets(&self.coach_targets, (Some(square), Leave::Faded));
    }

    pub fn highlight_hover_square(&self, square: Square, focus: Focus) {
        self.clear_hover();
        let (fill, width) = match focus {
            Focus::Square => (HOVER, 2.0),
            Focus::Target => (TARGET_HOVER, 4.0),
        };
        let cursor = self.mark(Layer::HoverCursor, square, (0.0, fill));
        self.outline(cursor, Stroke::new(width, fill.color, 0.95));
    }

    pub fn clear_hover(&self) {
        self.clear_layer(Layer::HoverCursor);
    }

    pub fn clear_highlights(&self) {
        self.clear_layers(&[
            Layer::Highlight,
            Layer::SetupZone,
            Layer::TackleZone,
            Layer::RangeOverlay,
            Layer::SprintRisk,
            Layer::DodgeRisk,
        ]);
    }

    pub(super) fn clear_layers(&self, layers: &[Layer]) {
        for layer in layers {
            self.clear_layer(*layer);
        }
    }

    pub fn highlight_setup_zone(&self, frame: Frame) {
        self.clear_layer(Layer::SetupZone);
        let stage = self.stage();
        let zone = stage.graphics(self.container);
        self.layers.add(Layer::SetupZone, zone);
        let block = LocalBlock {
            along: Span {
                min: 0,
                max: frame.arm.scrimmage,
            },
            across: frame.arm.setup_across,
        };
        stage.draw(zone, |pen| {
            let corners = block_corners(frame, &block);
            pen.fill_style(ZONE, 1.0);
            pen.fill_points(&corners);
            pen.line_style(2.0, ZONE, 1.0);
            pen.stroke_points(&corners);
        });
        stage.set_alpha(zone, 0.15);
        self.draw_setup_markings(frame);
        let breathe = Tween::of(zone)
            .from_to(Prop::Alpha, 0.15, 0.05)
            .duration(1500.0)
            .ease(Ease::SineInOut);
        stage.tween(breathe.yoyo().repeat(Repeat::Forever));
    }

    fn draw_setup_markings(&self, frame: Frame) {
        let arm = frame.arm;
        let line = Span {
            min: arm.scrimmage,
            max: arm.scrimmage,
        };
        let setup = Span {
            min: 0,
            max: arm.scrimmage,
        };
        let mut blocks = vec![(Paint::new(0x00e8_bd67, 0.14), line, arm.centre)];
        let wide = arm.wide.iter();
        blocks.extend(wide.map(|across| (Paint::new(0x0071_b9e7, 0.13), setup, *across)));
        if let Some(land) = frame.no_mans_land() {
            let whole = Span {
                min: 0,
                max: arm.width.saturating_sub(1),
            };
            blocks.push((Paint::new(0x00a4_4339, 0.13), land, whole));
        }
        let markings = self.stage().graphics(self.container);
        self.layers.add(Layer::SetupZone, markings);
        self.stage().draw(markings, |pen| {
            for (paint, along, across) in blocks {
                pen.fill_style(paint.color, paint.alpha);
                pen.fill_points(&block_corners(frame, &LocalBlock { along, across }));
            }
        });
    }

    pub fn draw_tackle_zones(&self, zones: impl IntoIterator<Item = Square>) {
        self.draw_square_fill(Layer::TackleZone, zones, Paint::new(0x00ff_0000, 0.2));
    }

    pub fn draw_sprint_risks(&self, risks: impl IntoIterator<Item = Square>) {
        self.draw_square_fill(Layer::SprintRisk, risks, Paint::new(0x00ff_ff00, 0.3));
    }

    pub fn draw_dodge_risks(&self, risks: impl IntoIterator<Item = Square>) {
        self.clear_layer(Layer::DodgeRisk);
        for square in risks {
            let fill = Paint::new(0x00ff_6600, 0.3);
            let shape = self.mark(Layer::DodgeRisk, square, (0.04, fill));
            self.outline(shape, Stroke::new(2.0, fill.color, 1.0));
        }
    }

    fn draw_square_fill(
        &self,
        layer: Layer,
        squares: impl IntoIterator<Item = Square>,
        fill: Paint,
    ) {
        self.clear_layer(layer);
        for square in squares {
            self.mark(layer, square, (0.0, fill));
        }
    }

    pub fn draw_range_overlay(&self, reachable: &[Square]) {
        self.clear_layer(Layer::RangeOverlay);
        let overlay = self.stage().graphics(self.container);
        self.layers.add(Layer::RangeOverlay, overlay);
        let all = (0..self.rows).flat_map(|y| (0..self.cols).map(move |x| Square::new(x, y)));
        self.stage().draw(overlay, |pen| {
            pen.fill_style(0, 0.45);
            for square in all.filter(|square| !reachable.contains(square)) {
                pen.fill_points(&square_corners(square, 0.0));
            }
        });
    }

    pub fn draw_assist_rings(&self, ours: &[Square], theirs: &[Square]) {
        self.clear_layer(Layer::AssistRing);
        for (squares, color) in [(ours, 0x004a_de80), (theirs, 0x00f8_7171)] {
            let stroke = Stroke::new(3.0, color, 1.0);
            self.outlined_squares(
                Layer::AssistRing,
                squares,
                (0.08, Paint::new(color, 0.12), stroke),
            );
        }
    }

    pub(super) fn outlined_squares(
        &self,
        layer: Layer,
        squares: &[Square],
        (depth, fill, stroke): (f64, Paint, Stroke),
    ) {
        for &square in squares {
            let shape = self.mark(layer, square, (depth, fill));
            self.outline(shape, stroke);
        }
    }

    pub fn set_path_behind_players(&self, is_behind: bool) {
        let depth = if is_behind {
            PITCH_DEPTH + 1.0
        } else {
            READOUT_DEPTH
        };
        self.stage().set_depth(self.readout, depth);
    }

    pub fn clear_layer(&self, layer: Layer) {
        self.layers.clear(self.stage(), layer);
    }

    #[must_use]
    pub fn layer_names(&self) -> Vec<&'static str> {
        self.layers().names()
    }

    #[must_use]
    pub fn visible_highlights(&self) -> Vec<Square> {
        let shown = [Layer::Highlight, Layer::BiteTarget].map(|layer| self.layers.nodes(layer));
        let shown = shown.into_iter().flatten();
        shown
            .filter(|node| self.stage().is_visible(*node))
            .map(|node| pixel_to_grid(self.stage().position(node)))
            .collect()
    }

    #[must_use]
    pub fn is_crowd_square(&self, square: Square) -> bool {
        let is_near =
            square.x >= -1 && square.y >= -1 && square.x <= self.cols && square.y <= self.rows;
        is_near && !self.is_on_pitch(square)
    }

    #[must_use]
    pub fn get_pixel_position(&self, square: Square) -> Point {
        grid_to_pixel(square)
    }

    #[must_use]
    pub fn world_to_grid(&self, at: Point) -> Square {
        pixel_to_grid(at)
    }
}
