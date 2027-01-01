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

const TILT_BEFORE_CONTACT_MS: f64 = 180.0;
const STRIDE: u32 = 4;
const JOLT: f64 = 5.0;
const JOLT_MS: f64 = 70.0;

impl PlayerSprite {
    pub fn foul_kick(self: &Rc<Self>, target: Point) -> (Moment, Playing) {
        let (stage, at) = (self.stage(), self.position());
        self.face(at, target);
        let gap = Point::new(target.x - at.x, target.y - at.y);
        if !self.has_animation(Clip::Kick) {
            self.tilt_soon(if gap.x < 0.0 { -1.0 } else { 1.0 });
        }
        let contact = stage.wait(KICK_CONTACT_MS);
        let (this, that) = (Rc::clone(self), Rc::clone(self));
        let kick = Tween::count(0.0, KICK_MS)
            .duration(KICK_MS)
            .on_update(move |elapsed| this.show_kick(gap, elapsed))
            .on_complete(move || that.end_kick());
        (contact, stage.tween(kick))
    }

    fn tilt_soon(&self, direction: f64) {
        let (stage, figure) = (self.stage().clone(), self.figure);
        let tilts = move || kick_gesture(&stage, figure, direction);
        self.stage()
            .after(KICK_CONTACT_MS - TILT_BEFORE_CONTACT_MS, tilts);
    }

    fn show_kick(&self, gap: Point, elapsed: f64) {
        let reach = kick_reach(elapsed, hypot(gap.x, gap.y * 2.0));
        self.stage()
            .set_position(self.figure, gap.x * reach, gap.y * reach);
        let stride = |index| {
            let strides = self.art.count(Clip::Run).max(1);
            Pose::new(Clip::Run, self.facing(), index % strides)
        };
        let pose = match kick_pose(elapsed) {
            KickPose::Running(index) => stride(index),
            KickPose::Kicking(index) if self.has_animation(Clip::Kick) => {
                Pose::new(Clip::Kick, self.facing(), index)
            }
            KickPose::Kicking(_) => stride(STRIDE),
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
