use alloc::string::ToString as _;

use super::{super::motion::turf_offset, PlayerSprite, body::Body};
use crate::{
    art::Sheet,
    figures::{Clip, Pose},
    stage::{Font, Point, Stage, Stroke, TextStyle, TextureId, Weight},
};

const TOKEN_RADIUS: f64 = 16.0;
const TOKEN_Y: f64 = -18.0;
const TOKEN_HEAD_Y: f64 = -36.0;
const WHITE: u32 = 0x00ff_ffff;

fn number_style() -> TextStyle {
    TextStyle {
        font: Font {
            family: "sans-serif".into(),
            size: 14.0,
            weight: Weight::Bold,
        },
        stroke: Some(Stroke::new(3.0, 0, 1.0)),
        ..TextStyle::default()
    }
}

impl PlayerSprite {
    #[must_use]
    pub fn texture_key(&self) -> &str {
        &self.key
    }

    #[must_use]
    pub fn sheet(&self) -> Sheet {
        let look = self.look.clone();
        Sheet {
            key: self.key.clone(),
            model: look.model,
            body: look.body,
            layers: look.layers,
            shades: look.shades,
            kit: look.kit,
            frame: self.art.frame,
            density: self.art.density,
            names: self.art.match_frame_names(),
        }
    }

    pub(super) fn take_new_picture(&self) {
        if !self.has_picture() && self.stage().texture(&self.key).is_some() {
            self.put_on_look();
        }
    }

    pub(super) fn put_on_look(&self) {
        let stage = self.stage();
        if let Some(Body::Token(node) | Body::Picture(node, _)) = self.body.take() {
            stage.destroy(node);
        }
        let texture = stage.texture(&self.key);
        let (body, head_y) = texture
            .and_then(|texture| self.picture(stage, texture))
            .unwrap_or_else(|| (self.token(stage), TOKEN_HEAD_Y));
        self.body.replace(Some(body));
        self.head_y.set(head_y);
        self.markers.move_to_head(stage, head_y);
        if let Some(pose) = self.act.shown.take() {
            self.show_pose(pose);
        }
    }

    fn picture(&self, stage: &Stage, texture: TextureId) -> Option<(Body, f64)> {
        let art = &self.art;
        let standing = Pose::new(Clip::Idle, self.facing(), 0).name();
        let info = stage.frame_info(texture, &standing)?;
        let texels = info.size.width / art.frame * art.density;
        let sprite = stage.sprite(self.figure, texture, &standing);
        stage.set_origin(sprite, art.anchor.x / art.frame, art.anchor.y / art.frame);
        stage.set_scale(sprite, 1.0 / texels);
        let head_y = info.offset.y / texels - art.anchor.y / art.density;
        Some((Body::Picture(sprite, texture), head_y))
    }

    fn token(&self, stage: &Stage) -> Body {
        let token = stage.container(self.figure);
        let disc = stage.circle(token, TOKEN_RADIUS);
        stage.set_position(disc, 0.0, TOKEN_Y);
        stage.set_fill_style(disc, self.look.kit.primary, 1.0);
        stage.set_stroke_style(disc, Stroke::new(2.0, WHITE, 1.0));
        let number = stage.text(token, &self.number.to_string(), &number_style());
        stage.set_origin(number, 0.5, 0.5);
        stage.set_position(number, 0.0, TOKEN_Y);
        Body::Token(token)
    }

    pub(super) fn has_picture(&self) -> bool {
        matches!(&*self.body.borrow(), Some(Body::Picture(..)))
    }

    pub(super) fn has_animation(&self, clip: Clip) -> bool {
        let Some(Body::Picture(_, texture)) = &*self.body.borrow() else {
            return false;
        };
        let first = Pose::new(clip, self.facing(), 0).name();
        self.stage().frame_info(*texture, &first).is_some()
    }

    pub(super) fn show_pose(&self, pose: Pose) {
        let pose = self.run_variant(pose);
        if self.act.shown.replace(Some(pose)) != Some(pose) {
            self.draw_pose(pose);
        }
    }

    fn run_variant(&self, pose: Pose) -> Pose {
        if !matches!(pose.clip, Clip::Run | Clip::RunBall) {
            return pose;
        }
        let carry = Pose::new(Clip::RunBall, pose.facing, pose.index);
        if self.art.count(Clip::RunBall) > pose.index
            && self.is_marked_as_carrier()
            && let Some(Body::Picture(_, texture)) = &*self.body.borrow()
            && self.stage().frame_info(*texture, &carry.name()).is_some()
        {
            return carry;
        }
        Pose::new(Clip::Run, pose.facing, pose.index)
    }

    fn draw_pose(&self, pose: Pose) {
        let stage = self.stage();
        match &*self.body.borrow() {
            Some(Body::Picture(sprite, _)) => {
                let shift = self.ground_shift(pose);
                stage.set_frame(*sprite, &pose.name());
                stage.set_position(*sprite, shift.x, shift.y);
            }
            Some(Body::Token(token)) => {
                let lies = matches!(pose.clip, Clip::Fall | Clip::Spill);
                stage.set_scale_xy(*token, 1.0, if lies { 0.5 } else { 1.0 });
            }
            None => {}
        }
    }

    fn ground_shift(&self, pose: Pose) -> Point {
        let build = self.art.build(&self.look.body);
        let landing = build.and_then(|build| build.landings.get(&pose.clip));
        landing.map_or_else(Point::default, |landing| {
            turf_offset(landing, pose.facing, pose.index)
        })
    }
}
