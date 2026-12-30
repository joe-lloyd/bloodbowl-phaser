use alloc::{boxed::Box, format, rc::Rc, string::ToString as _, vec::Vec};
use core::cell::RefCell;

use domain::{
    ids::PlayerId,
    square::Square,
    state::{player::Player, words::Status},
};

use crate::{
    ground::{Pitch, STEP_MS},
    playback::Drawing,
    show::Show,
    stage::{
        Ease, Font, HitArea, Node, Paint, Point, Prop, Rect, Size, Stage, Stroke, TextStyle, Tween,
        Weight,
    },
    tasks::Task,
};

const PLAYER_DEPTH: f64 = 100.0;
const HALO: u32 = 0x00ff_e066;
const TURN_RING: u32 = 0x00ff_ffff;

pub struct Marker {
    stage: Stage,
    id: PlayerId,
    pub node: Node,
    body: Node,
    halo: Node,
    walk: RefCell<Option<Task>>,
}

fn number_style() -> TextStyle {
    TextStyle {
        font: Font {
            family: "sans-serif".into(),
            size: 18.0,
            weight: Weight::Bold,
        },
        paint: Paint::solid(0x00ff_ffff),
        stroke: Some(Stroke::new(4.0, 0, 1.0)),
        resolution: 2.0,
        ..TextStyle::default()
    }
}

impl Marker {
    #[must_use]
    pub fn new(show: &Show, player: &Player) -> Self {
        let stage = show.stage().clone();
        let kit = show.kit_of(player.team);
        let node = stage.container(stage.world());
        let halo = stage.ellipse(node, Size::new(70.0, 36.0));
        stage.set_stroke_style(halo, Stroke::new(4.0, HALO, 1.0));
        stage.set_visible(halo, false);
        let shadow = stage.ellipse(node, Size::new(44.0, 20.0));
        stage.set_fill_style(shadow, 0, 0.35);
        let body = stage.container(node);
        let disc = stage.ellipse(body, Size::new(34.0, 44.0));
        stage.set_position(disc, 0.0, -20.0);
        stage.set_fill_style(disc, kit.primary, 1.0);
        stage.set_stroke_style(disc, Stroke::new(3.0, kit.secondary, 1.0));
        let number = stage.text(body, &player.card.number.to_string(), &number_style());
        stage.set_origin(number, 0.5, 0.5);
        stage.set_position(number, 0.0, -20.0);
        let area = Rect::new(Point::new(-24.0, -46.0), Size::new(48.0, 56.0));
        stage.set_hit_area(node, HitArea::Rect(area));
        stage.set_name(node, &format!("player-{}", player.card.key));
        Self {
            stage,
            id: player.id,
            node,
            body,
            halo,
            walk: RefCell::default(),
        }
    }

    pub fn update_status(&self, player: &Player) {
        let (alpha, height) = match player.status {
            Status::Active => (1.0, 1.0),
            Status::Prone => (0.85, 0.55),
            Status::Stunned => (0.6, 0.4),
            Status::Reserve => (0.9, 0.8),
            Status::Ko | Status::Injured | Status::Dead | Status::Removed => (0.35, 0.8),
        };
        self.stage.set_alpha(self.node, alpha);
        self.stage.set_scale_xy(self.body, 1.0, height);
    }

    pub fn stand_at(&self, at: Point) {
        if self.is_walking() {
            return;
        }
        self.stage.set_position(self.node, at.x, at.y);
        self.stage.set_depth(self.node, PLAYER_DEPTH + at.y);
    }

    pub fn highlight(&self, is_lit: bool) {
        self.stage.set_visible(self.halo, is_lit);
    }

    fn is_walking(&self) -> bool {
        let walk = self.walk.borrow();
        walk.as_ref().is_some_and(|walk| !walk.has_ended())
    }

    pub fn motion(&self) -> Drawing {
        let walk = self.walk.borrow().clone();
        Box::pin(async move {
            if let Some(walk) = walk {
                walk.await;
            }
        })
    }

    pub fn animate_movement(&self, stops: Vec<Point>, after: impl FnOnce() + 'static) {
        let (stage, node) = (self.stage.clone(), self.node);
        let before = self.motion();
        let walk = self.stage.spawn_for(self.node, async move {
            before.await;
            for at in stops {
                stage.set_depth(node, PLAYER_DEPTH + at.y);
                let step = Tween::of(node).to(Prop::X, at.x).to(Prop::Y, at.y);
                stage
                    .tween(step.duration(STEP_MS).ease(Ease::Linear))
                    .await?;
            }
            after();
            Ok(())
        });
        self.walk.replace(Some(walk));
    }

    #[must_use]
    pub const fn id(&self) -> PlayerId {
        self.id
    }

    pub fn jump(&self) {
        let hop = Tween::of(self.body).to(Prop::Y, -18.0);
        self.stage
            .tween(hop.duration(180.0).ease(Ease::QuadOut).yoyo());
    }

    pub fn show_turn(&self, has_turn: bool) {
        let ring = if has_turn { TURN_RING } else { 0 };
        let alpha = if has_turn { 0.5 } else { 0.35 };
        if let Some(shadow) = self.stage.children(self.node).get(1) {
            self.stage.set_fill_style(*shadow, ring, alpha);
        }
    }
}

pub(super) fn stops_along(pitch: &Rc<Pitch>, path: &[Square], to: Square) -> Vec<Point> {
    let whole: Vec<Square> = if path.is_empty() {
        Vec::from([to])
    } else {
        path.to_vec()
    };
    whole
        .into_iter()
        .map(|square| pitch.get_pixel_position(square))
        .collect()
}
