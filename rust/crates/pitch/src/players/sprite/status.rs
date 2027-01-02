use domain::state::words::{ConditionKind, Status};

use super::{DugoutPose, PlayerSprite, Start};
use crate::{
    figures::{Clip, Facing, Pose},
    maths::{cos, sin},
    players::motion::PLANTED_POSE,
    stage::{Point, Stroke},
};

const PASS_RELEASE_FRAME: u32 = 8;
const ACTIVATED_ALPHA: f64 = 0.55;
const FROG_SCALE: f64 = 0.55;
const DROPPED_ASIDE: f64 = 22.0;
const DROPPED_Y: f64 = 3.0;

fn has_planted(pose: Pose) -> bool {
    pose.clip == Clip::Plant && pose.index >= PLANTED_POSE
}

const fn dropped_ball(facing: Facing) -> Point {
    let aside = match facing {
        Facing::Ne | Facing::E | Facing::Se => -DROPPED_ASIDE,
        Facing::S | Facing::Sw | Facing::W | Facing::Nw | Facing::N => DROPPED_ASIDE,
    };
    Point::new(aside, DROPPED_Y)
}

impl PlayerSprite {
    pub fn set_dugout_pose(&self, pose: DugoutPose, start: Start) {
        self.standing.dugout_pose.set(Some(pose));
        self.change_status(start);
    }

    #[must_use]
    pub fn is_benched(&self) -> bool {
        self.standing.dugout_pose.get().is_some()
    }

    pub fn take_off(&self) -> Option<Facing> {
        let is_lying = self.act.clip.get() == Clip::Fall;
        self.standing.is_shoved.set(false);
        self.standing.is_felled.set(false);
        self.set_visible(false);
        is_lying.then(|| self.facing())
    }

    fn awaits_stretcher(&self) -> bool {
        self.standing.is_felled.get() && !self.is_on_pitch()
    }

    pub fn set_visible(&self, is_visible: bool) {
        let is_kept = self.standing.is_shoved.get() || self.awaits_stretcher();
        self.stage().set_visible(self.node, is_visible || is_kept);
    }

    #[must_use]
    pub fn is_visible(&self) -> bool {
        self.stage().is_visible(self.node)
    }

    pub fn update_status(&self) {
        self.change_status(Start::Fresh);
    }

    pub(super) fn change_status(&self, start: Start) {
        if self.is_down() || !self.is_on_pitch() {
            self.stop_hanging();
        }
        if let Some(pose) = self.standing.dugout_pose.get() {
            self.show_dugout_pose(pose, start);
            return;
        }
        if self.standing.is_shoved.get() || self.awaits_stretcher() {
            return;
        }
        self.standing.is_felled.set(false);
        self.set_visible(self.is_on_pitch());
        let has_fallen = self.act.clip.get() == Clip::Fall;
        if self.is_down() && !has_fallen {
            self.play(Clip::Fall, start);
        } else if !self.is_down() && has_fallen {
            self.play(Clip::Idle, Start::Fresh);
        }
        let stage = self.stage();
        stage.set_alpha(self.figure, 1.0);
        let is_stunned = self.player(|player| player.is(Status::Stunned));
        stage.set_visible(self.markers.stunned, is_stunned == Some(true));
        self.refresh_team_turn_border();
        self.refresh_conditions();
    }

    fn show_dugout_pose(&self, pose: DugoutPose, start: Start) {
        self.set_visible(true);
        self.play(
            match pose {
                DugoutPose::Lying => Clip::Fall,
                DugoutPose::Standing => Clip::Idle,
            },
            start,
        );
        let stage = self.stage();
        stage.set_alpha(self.figure, 1.0);
        stage.set_scale(self.figure, 1.0);
        let markers = &self.markers;
        let hidden = [
            markers.stunned,
            markers.distracted,
            markers.frog,
            self.rings.turn,
        ];
        for marker in hidden {
            stage.set_visible(marker, false);
        }
    }

    fn refresh_conditions(&self) {
        let has = |kind: ConditionKind| {
            let has = self.player(|player| player.has_condition(kind));
            has.unwrap_or(false)
        };
        let (stage, is_frog) = (self.stage(), has(ConditionKind::Frog));
        stage.set_visible(self.markers.distracted, has(ConditionKind::Distracted));
        stage.set_visible(self.markers.frog, is_frog);
        stage.set_scale(self.figure, if is_frog { FROG_SCALE } else { 1.0 });
    }

    pub fn reset_orientation(&self) {
        self.stop_hanging();
        self.stage().set_angle(self.figure, 0.0);
        self.set_facing(self.home_facing);
        if !self.is_down() {
            self.play(Clip::Idle, Start::Fresh);
        }
        self.refresh_team_turn_border();
    }

    pub fn set_team_turn_border(&self, is_shown: bool) {
        self.standing.has_turn_border.set(is_shown);
        self.refresh_team_turn_border();
    }

    fn refresh_team_turn_border(&self) {
        if self.standing.is_shoved.get() {
            return;
        }
        let status = self.player(|player| player.status);
        let stroke = match status {
            Some(Status::Stunned) => Stroke::new(3.0, 0x00ff_a500, 0.9),
            Some(Status::Prone) => Stroke::new(3.0, 0x00ff_ff00, 0.9),
            Some(
                Status::Active
                | Status::Reserve
                | Status::Ko
                | Status::Injured
                | Status::Dead
                | Status::Removed,
            )
            | None => Stroke::new(2.0, 0x00ff_ffff, 0.4),
        };
        let is_shown = self.standing.has_turn_border.get() || self.is_down();
        self.stage().set_stroke_style(self.rings.turn, stroke);
        self.stage().set_visible(self.rings.turn, is_shown);
    }

    pub fn set_activated(&self, is_activated: bool) {
        if !is_activated {
            self.update_status();
        }
        let fade = &self.standing.is_faded_after_barge;
        if fade.get().is_some() {
            fade.set(Some(is_activated));
        } else if is_activated {
            self.fade();
        }
    }

    pub(super) fn fade(&self) {
        self.stage().set_alpha(self.figure, ACTIVATED_ALPHA);
    }

    #[must_use]
    pub fn hand(&self, rest: Point) -> Point {
        let shown = self.act.shown.get();
        if let Some(pose) = shown.filter(|pose| has_planted(*pose)) {
            return dropped_ball(pose.facing);
        }
        let grip = shown.and_then(|pose| self.grip_at(pose));
        grip.unwrap_or_else(|| {
            let figure = self.stage().position(self.figure);
            Point::new(rest.x + figure.x, rest.y + figure.y)
        })
    }

    const fn release_pose(&self) -> Pose {
        Pose::new(Clip::Pass, self.facing(), PASS_RELEASE_FRAME)
    }

    #[must_use]
    pub fn pass_grip(&self) -> Option<Point> {
        self.art
            .has_pass_grip
            .then(|| self.grip_at(self.release_pose()))?
    }

    #[must_use]
    pub fn pass_release(&self) -> Option<f64> {
        self.grip_at(self.release_pose())?;
        Some(1000.0 * f64::from(PASS_RELEASE_FRAME) / self.fps(Clip::Pass))
    }

    fn grip_at(&self, pose: Pose) -> Option<Point> {
        let grip = self.art.ball_grip(pose, self.grip_body.as_deref())?;
        let (stage, figure) = (self.stage(), self.figure);
        let (at, scale) = (stage.position(figure), stage.scale(figure));
        let turn = stage.rotation(figure);
        let (sine, cosine) = (sin(turn), cos(turn));
        let (x, y) = (grip.x * scale.x, grip.y * scale.y);
        Some(Point::new(
            x * cosine - y * sine + at.x,
            x * sine + y * cosine + at.y,
        ))
    }

    #[cfg(test)]
    pub(crate) fn is_marked_as_carrier(&self) -> bool {
        self.stage().is_visible(self.markers.carrier_badge)
    }

    pub fn set_carrying_ball(&self, is_carrying: bool) {
        self.stage().set_visible(self.rings.carrier, is_carrying);
        self.stage()
            .set_visible(self.markers.carrier_badge, is_carrying);
    }

    pub fn highlight(&self, color: u32) {
        let ring = self.rings.selection;
        self.stage()
            .set_stroke_style(ring, Stroke::new(4.0, color, 1.0));
        self.stage().set_visible(ring, true);
    }

    pub fn unhighlight(&self) {
        self.stage().set_visible(self.rings.selection, false);
    }

    pub fn set_remote_selected(&self, is_selected: bool) {
        self.stage()
            .set_visible(self.rings.remote_selection, is_selected);
    }
}
