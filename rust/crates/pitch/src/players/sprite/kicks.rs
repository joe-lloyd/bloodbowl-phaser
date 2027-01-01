use alloc::rc::Rc;

use super::{PlayerSprite, Start};
use crate::{
    figures::{Clip, Pose},
    maths::hypot,
    players::{
        effects::kick_gesture,
        motion::{KICK_CONTACT_MS, KICK_MS, KickPose, kick_pose, kick_reach},
    },
    stage::{Ease, Playing, Point, Prop, Tween},
    tasks::Moment,
};

const TILT_CONTACT_MS: f64 = 170.0;
const TILT_MS: f64 = 400.0;
const JOLT: f64 = 5.0;
const JOLT_MS: f64 = 70.0;

impl PlayerSprite {
    pub fn foul_kick(self: &Rc<Self>, target: Point) -> (Moment, Playing) {
        let at = self.position();
        self.face(at, target);
        let can_kick = self.has_animation(Clip::Kick);
        let gap = Point::new(target.x - at.x, target.y - at.y);
        if !can_kick {
            let direction = if gap.x < 0.0 { -1.0 } else { 1.0 };
            kick_gesture(self.stage(), self.figure, direction);
        }
        let contact = self.stage().wait(if can_kick {
            KICK_CONTACT_MS
        } else {
            TILT_CONTACT_MS
        });
        let played = if can_kick {
            self.play_kick(gap)
        } else {
            self.stage().after(TILT_MS, || {})
        };
        (contact, played)
    }

    fn play_kick(self: &Rc<Self>, gap: Point) -> Playing {
        let (this, that) = (Rc::clone(self), Rc::clone(self));
        let kick = Tween::count(0.0, KICK_MS)
            .duration(KICK_MS)
            .on_update(move |elapsed| this.show_kick(gap, elapsed))
            .on_complete(move || that.end_kick());
        self.stage().tween(kick)
    }

    fn show_kick(&self, gap: Point, elapsed: f64) {
        let reach = kick_reach(elapsed, hypot(gap.x, gap.y * 2.0));
        self.stage()
            .set_position(self.figure, gap.x * reach, gap.y * reach);
        let facing = self.facing();
        let pose = match kick_pose(elapsed) {
            KickPose::Running(index) => {
                let strides = self.art.count(Clip::Run).max(1);
                Pose::new(Clip::Run, facing, index % strides)
            }
            KickPose::Kicking(index) => Pose::new(Clip::Kick, facing, index),
        };
        self.act.held.set(Some(pose));
    }

    fn end_kick(&self) {
        self.stage().set_position(self.figure, 0.0, 0.0);
        self.act.held.set(None);
        if !self.is_down() {
            self.play(Clip::Idle, Start::Fresh);
        }
    }

    pub fn jolt(&self, from: Point) {
        let at = self.position();
        let direction = if at.x < from.x { -1.0 } else { 1.0 };
        let hop = Tween::of(self.figure)
            .to(Prop::X, direction * JOLT)
            .to(Prop::Y, -JOLT);
        self.stage()
            .tween(hop.duration(JOLT_MS).ease(Ease::QuadOut).yoyo());
    }
}
