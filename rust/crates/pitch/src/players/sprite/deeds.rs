use alloc::rc::Rc;

use super::{DugoutPose, PlayerSprite, Start, body::Body};
use crate::{
    figures::Clip,
    maths::hypot,
    players::{
        effects::{kick_gesture, throw_gesture},
        motion::{DodgeBody, SWING_MS, swing_frame, swing_reach},
    },
    stage::{Ease, Node, Point, Prop, Rect, Repeat, Size, Tween},
};

const AFTER_A_DEED_MS: f64 = 150.0;
const CHEER_JUMPS: f64 = 3.0;
const LONGEST_CHEER_WAIT_MS: f64 = 400.0;
const CUE: u32 = 0x0010_2236;
const CUE_LINE: u32 = 0x00ff_d081;

struct Swing {
    body: DodgeBody,
    reach: Point,
}

fn direction_of(dx: f64) -> f64 {
    if dx < 0.0 { -1.0 } else { 1.0 }
}

impl PlayerSprite {
    fn may_act(&self) -> bool {
        !self.is_down() && self.standing.dugout_pose.get().is_none()
    }

    pub fn swing(self: &Rc<Self>, target: Point) {
        if !self.may_act() {
            return;
        }
        let at = self.position();
        self.face(at, target);
        if !self.has_animation(Clip::Block) {
            return;
        }
        self.play(Clip::Block, Start::Fresh);
        let (dx, dy) = (target.x - at.x, target.y - at.y);
        let room = 1.0 + self.head_y.get() * 0.72 / hypot(dx, 2.0 * dy);
        let reach = room.clamp(0.2, 0.72);
        let swing = Swing {
            body: self.dodge_body(),
            reach: Point::new(dx * reach, dy * reach),
        };
        let (this, that) = (Rc::clone(self), Rc::clone(self));
        let count = Tween::count(0.0, SWING_MS)
            .duration(SWING_MS)
            .on_update(move |elapsed| this.show_swing(&swing, elapsed))
            .on_complete(move || that.end_swing());
        self.stage().tween(count);
    }

    fn show_swing(&self, swing: &Swing, elapsed: f64) {
        if self.act.clip.get() == Clip::Block {
            let lunge = swing_reach(elapsed);
            let Point { x, y } = swing.reach;
            self.stage().set_position(self.figure, x * lunge, y * lunge);
            let pose = swing_frame(&swing.body, elapsed);
            self.act.held.set(Some(pose));
        }
    }

    fn end_swing(&self) {
        self.stage().set_position(self.figure, 0.0, 0.0);
        self.act.held.set(None);
        if self.act.clip.get() == Clip::Block {
            self.play(Clip::Idle, Start::Fresh);
        }
    }

    pub fn block(self: &Rc<Self>, target: Option<Point>) {
        if self.may_act() {
            if let Some(target) = target {
                self.face(self.position(), target);
            }
            self.act_out(Clip::Block);
        }
    }

    pub fn throw_pass(self: &Rc<Self>, target: Point) {
        if !self.may_act() {
            return;
        }
        let at = self.position();
        self.face(at, target);
        if self.has_animation(Clip::Pass) {
            self.act_out(Clip::Pass);
        } else {
            self.animate_throw_gesture(direction_of(target.x - at.x));
        }
    }

    fn act_out(self: &Rc<Self>, clip: Clip) {
        if !self.has_animation(clip) {
            return;
        }
        self.play(clip, Start::Fresh);
        let ms = f64::from(self.art.count(clip)) / self.fps(clip) * 1000.0;
        let this = Rc::clone(self);
        self.stage().after(ms + AFTER_A_DEED_MS, move || {
            if this.act.clip.get() == clip && !this.is_down() {
                this.play(Clip::Idle, Start::Fresh);
            }
        });
    }

    pub fn animate_throw_gesture(&self, direction: f64) {
        throw_gesture(self.stage(), self.figure, direction_of(direction));
    }

    pub fn animate_kick_gesture(&self, direction: f64) {
        kick_gesture(self.stage(), self.figure, direction_of(direction));
    }

    #[must_use]
    pub fn signal_speech(&self) -> Node {
        let stage = self.stage();
        let cue = stage.graphics(self.node);
        stage.set_position(cue, 0.0, self.head_y.get() - 52.0);
        let bubble = Rect::new(Point::new(-25.0, -16.0), Size::new(50.0, 30.0));
        stage.draw(cue, |pen| {
            pen.fill_style(CUE, 1.0);
            pen.fill_rounded_rect(bubble, 11.0);
            pen.line_style(3.0, CUE_LINE, 1.0);
            pen.stroke_rounded_rect(bubble, 11.0);
            pen.fill_style(CUE_LINE, 1.0);
            pen.fill_triangle([(-8.0, 13.0), (8.0, 13.0), (0.0, 23.0)].map(Point::from));
            for x in [-12.0, 0.0, 12.0] {
                pen.fill_circle((x, -1.0), 3.5);
            }
        });
        let is_idle = self.act.clip.get() == Clip::Idle;
        let may_nod = is_idle && !self.show.device().has_reduced_motion;
        if let Some(Body::Picture(sprite, _)) = &*self.body.borrow()
            && may_nod
        {
            let nod = Tween::of(*sprite).to(Prop::Y, -13.0).duration(155.0);
            let nod = nod.ease(Ease::SineInOut).yoyo();
            stage.tween(nod.repeat(Repeat::Times(1)));
        }
        cue
    }

    fn may_cheer(&self) -> bool {
        !self.is_down() && self.standing.dugout_pose.get() != Some(DugoutPose::Lying)
    }

    pub async fn play_celebrate_animation(self: Rc<Self>) {
        if !self.may_cheer() {
            return;
        }
        self.motion().await;
        if !self.may_cheer() {
            return;
        }
        let wait = self.show.random() * LONGEST_CHEER_WAIT_MS;
        self.stage().wait(wait).await;
        if !self.may_cheer() {
            return;
        }
        self.play(Clip::Cheer, Start::Fresh);
        let frames = f64::from(self.art.count(Clip::Cheer));
        let ms = CHEER_JUMPS * frames / self.fps(Clip::Cheer) * 1000.0;
        self.stage().wait(ms).await;
        if self.act.clip.get() == Clip::Cheer {
            self.play(Clip::Idle, Start::Fresh);
        }
    }
}
