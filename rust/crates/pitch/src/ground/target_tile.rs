use domain::square::Square;

use super::diamond::diamond;
use crate::{
    iso::grid_to_pixel,
    show::Show,
    stage::{Ease, Node, Paint, Prop, Repeat, Stage, Stroke, Tween},
};

const CASING: u32 = 0x0008_090b;
const SIZE: f64 = 0.9;
const ENTER_MS: f64 = 320.0;
const LEAVE_MS: f64 = 260.0;
const RIPPLE_MS: f64 = 480.0;
const GLOW_MS: f64 = 700.0;
const LOOSE_SCALE: f64 = 0.69;
const LOOSE_ALPHA: f64 = 0.68;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Tone {
    Attack,
    Ball,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Leave {
    Landed,
    Faded,
}

#[derive(Clone, Copy)]
pub(super) struct TargetTile {
    tile: Node,
    casing: Node,
    face: Node,
}

impl Tone {
    const fn color(self) -> u32 {
        match self {
            Self::Attack => 0x00e0_453a,
            Self::Ball => 0x00f5_c542,
        }
    }

    const fn fill(self) -> f64 {
        match self {
            Self::Attack => 0.26,
            Self::Ball => 0.22,
        }
    }

    const fn enter_scale(self) -> f64 {
        match self {
            Self::Attack => 0.3,
            Self::Ball => 0.7,
        }
    }
}

fn surface(stage: &Stage, parent: Node, tone: Tone) -> TargetTile {
    let color = tone.color();
    let tile = stage.container(parent);
    let casing = diamond(stage, tile, (SIZE, Paint::new(CASING, 0.0)));
    stage.set_stroke_style(casing, Stroke::new(6.0, CASING, 0.45));
    let face = diamond(stage, tile, (SIZE, Paint::new(color, tone.fill())));
    stage.set_stroke_style(face, Stroke::new(3.0, color, 1.0));
    TargetTile { tile, casing, face }
}

#[must_use]
pub fn loose_ball_tile(stage: &Stage, parent: Node) -> Node {
    let tile = surface(stage, parent, Tone::Ball).tile;
    stage.set_scale(tile, LOOSE_SCALE);
    stage.set_alpha(tile, LOOSE_ALPHA);
    tile
}

impl TargetTile {
    pub(super) fn draw(show: &Show, parent: Node, (square, tone): (Square, Tone)) -> Self {
        let (stage, centre) = (show.stage(), grid_to_pixel(square));
        let target = surface(stage, parent, tone);
        stage.set_position(target.tile, centre.x, centre.y);
        if show.device().has_reduced_motion {
            return target;
        }
        stage.set_alpha(target.tile, 0.0);
        stage.set_scale(target.tile, tone.enter_scale());
        let enter = Tween::of(target.tile)
            .to(Prop::Alpha, 1.0)
            .to(Prop::Scale, 1.0);
        stage.tween(enter.duration(ENTER_MS).ease(Ease::BackOut));
        if tone == Tone::Ball {
            let glow = Tween::of(target.face)
                .from_to(Prop::FillAlpha, 0.14, 0.32)
                .duration(GLOW_MS)
                .delay(ENTER_MS);
            stage.tween(glow.yoyo().repeat(Repeat::Forever).ease(Ease::SineInOut));
        }
        target
    }

    fn ripple(self, stage: &Stage) {
        let Some(parent) = stage.parent(self.tile) else {
            return;
        };
        let color = Tone::Ball.color();
        let ring = diamond(stage, parent, (SIZE, Paint::new(color, 0.0)));
        stage.set_stroke_style(ring, Stroke::new(3.0, color, 0.9));
        let at = stage.position(self.tile);
        stage.set_position(ring, at.x, at.y);
        let spread = Tween::of(ring).to(Prop::Scale, 1.7).to(Prop::Alpha, 0.0);
        stage.tween(
            spread
                .duration(RIPPLE_MS)
                .ease(Ease::QuadOut)
                .then_destroy(),
        );
    }

    pub(super) fn leave(self, show: &Show, leave: Leave) {
        let stage = show.stage();
        for node in [self.tile, self.casing, self.face] {
            stage.kill_tweens_of(node);
        }
        if show.device().has_reduced_motion {
            return stage.destroy(self.tile);
        }
        let scale = match leave {
            Leave::Landed => {
                self.ripple(stage);
                1.0
            }
            Leave::Faded => 0.55,
        };
        let fade = Tween::of(self.tile)
            .to(Prop::Alpha, 0.0)
            .to(Prop::Scale, scale);
        stage.tween(fade.duration(LEAVE_MS).ease(Ease::QuadIn).then_destroy());
    }
}
