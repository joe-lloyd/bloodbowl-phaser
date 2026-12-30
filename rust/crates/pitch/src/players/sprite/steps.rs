use alloc::{rc::Rc, vec::Vec};

use super::{Moved, PlayerSprite, Start};
use crate::{
    figures::Clip,
    maths::lerp,
    players::{
        effects::{glint, kick_up_turf},
        motion::{
            CONTACT_MS, DodgeBody, DodgeMotion, SWING_MS, dodge_ease, dodge_frame, spill_facing,
            swing_reach,
        },
    },
    stage::{Playing, Point, Prop, Tween},
};

pub(crate) const STEP_MS: f64 = 200.0;

const LEAN: f64 = 0.45;

struct Dodging {
    from: Point,
    to: Point,
    motion: DodgeMotion,
    body: DodgeBody,
    landing: DodgeBody,
    lean: f64,
    scale: f64,
}

impl PlayerSprite {
    pub(super) fn dodge_body(&self) -> DodgeBody {
        DodgeBody {
            art: Rc::clone(&self.art),
            facing: self.facing(),
            is_smooth: self.has_animation(Clip::Dodge),
        }
    }

    fn slide(&self, to: Point) -> Playing {
        let slide = Tween::of(self.node).to(Prop::X, to.x).to(Prop::Y, to.y);
        self.stage().tween(slide.duration(STEP_MS * LEAN))
    }

    pub async fn animate_movement(
        self: Rc<Self>,
        path: Vec<Point>,
        dodge: Option<DodgeMotion>,
    ) -> Moved {
        let mut path = path;
        if let Some(motion) = dodge.filter(|_| !path.is_empty()) {
            let first = path.remove(0);
            self.dodge(first, motion).await?;
        }
        if path.is_empty() {
            return Ok(());
        }
        let steps = self.steps_along(path);
        self.play(Clip::Run, Start::Kept);
        self.stage().chain(steps).await?;
        if !self.is_down() && self.queued_moves.get() <= 1 {
            self.play(Clip::Idle, Start::Fresh);
        }
        Ok(())
    }

    fn steps_along(self: &Rc<Self>, path: Vec<Point>) -> Vec<Tween> {
        let mut from = self.position();
        let mut duration = match self.act.leaned_from.get() {
            Some(_) => STEP_MS * (1.0 - LEAN),
            None => STEP_MS,
        };
        let steps = path.into_iter().map(|to| {
            let (this, start) = (Rc::clone(self), from);
            let step = Tween::of(self.node).to(Prop::X, to.x).to(Prop::Y, to.y);
            let step = step.duration(duration);
            from = to;
            duration = STEP_MS;
            step.on_start(move || this.face(start, to))
        });
        steps.collect()
    }

    pub async fn lean_toward(self: Rc<Self>, to: Point) -> Moved {
        if self.act.leaned_from.get().is_some() {
            return Ok(());
        }
        let from = self.position();
        self.face(from, to);
        self.play(Clip::Run, Start::Kept);
        let there = Point::new(lerp(from.x, to.x, LEAN), lerp(from.y, to.y, LEAN));
        self.slide(there).await?;
        self.act.leaned_from.set(Some(from));
        self.act.holds_next.set(true);
        Ok(())
    }

    pub async fn step_back(self: Rc<Self>) -> Moved {
        let Some(home) = self.act.leaned_from.get() else {
            return Ok(());
        };
        self.play(Clip::Idle, Start::Fresh);
        self.slide(home).await
    }

    async fn dodge(self: &Rc<Self>, to: Point, motion: DodgeMotion) -> Moved {
        let from = self.position();
        self.face(from, to);
        self.play(Clip::Run, Start::Fresh);
        let body = self.dodge_body();
        let facing = spill_facing(motion.marker.unwrap_or(from), to, &body);
        self.dodge_impact(&motion);
        self.act.held.set(Some(dodge_frame(&body, &motion, 0.0)));
        let dodging = Rc::new(Dodging {
            from,
            to,
            motion,
            landing: DodgeBody {
                facing,
                ..body.clone()
            },
            body,
            lean: if to.x >= from.x { 1.0 } else { -1.0 },
            scale: self.stage().scale(self.figure).x,
        });
        let (this, shown) = (Rc::clone(self), Rc::clone(&dodging));
        let count = Tween::count(0.0, motion.duration).duration(motion.duration);
        let count = count.on_update(move |elapsed| this.show_dodge(&shown, elapsed));
        self.stage().tween(count).await?;
        self.end_dodge(&dodging);
        Ok(())
    }

    fn show_dodge(&self, dodging: &Dodging, elapsed: f64) {
        let Dodging {
            from,
            to,
            motion,
            body,
            landing,
            lean,
            scale,
        } = dodging;
        let share = dodge_ease(motion, elapsed / motion.duration);
        self.set_position(Point::new(
            lerp(from.x, to.x, share),
            lerp(from.y, to.y, share),
        ));
        let is_falling = motion.has_failed && elapsed > CONTACT_MS + 20.0;
        let shown = if is_falling { landing } else { body };
        self.act.held.set(Some(dodge_frame(shown, motion, elapsed)));
        let dip = if body.is_smooth || is_falling {
            0.0
        } else {
            swing_reach(elapsed.min(SWING_MS))
        };
        self.stage().set_angle(self.figure, lean * 22.0 * dip);
        self.stage()
            .set_scale_xy(self.figure, *scale, scale * (1.0 - 0.27 * dip));
    }

    fn end_dodge(&self, dodging: &Dodging) {
        let Dodging {
            motion,
            landing,
            scale,
            ..
        } = dodging;
        self.act.held.set(None);
        self.stage().set_angle(self.figure, 0.0);
        self.stage().set_scale(self.figure, *scale);
        if !motion.has_failed {
            self.play(Clip::Idle, Start::Fresh);
            return;
        }
        self.play(Clip::Fall, Start::Kept);
        let lying = dodge_frame(landing, motion, motion.duration);
        self.act.lying.set(Some(lying));
        self.land();
    }

    fn dodge_impact(self: &Rc<Self>, motion: &DodgeMotion) {
        let stage = self.stage();
        if motion.has_failed && motion.marker.is_some() {
            let this = Rc::clone(self);
            stage.after(CONTACT_MS, move || {
                if this.is_visible() {
                    let (at, depth) = (this.position(), this.stage().depth(this.node));
                    let chest = Point::new(at.x, at.y + this.head_y.get() * 0.74);
                    glint(this.stage(), chest, depth + 60.0);
                }
            });
        }
        let (rest, spread) = if motion.has_failed {
            ((motion.duration - CONTACT_MS) * 0.54, 2.0)
        } else {
            (35.0, 1.4)
        };
        let this = Rc::clone(self);
        stage.after(CONTACT_MS + rest, move || {
            if this.is_visible() {
                let depth = this.stage().depth(this.node) + 1.0;
                kick_up_turf(this.stage(), this.position(), (spread, depth));
            }
        });
    }
}
