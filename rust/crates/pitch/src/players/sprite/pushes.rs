use alloc::rc::Rc;
use core::cell::Cell;

use super::{Moved, PlayerSprite, Start};
use crate::{
    figures::Clip,
    maths::lerp,
    players::motion::{
        BARGE_CONTACT_MS, BARGE_MS, KNOCK_LAND_MS, KNOCK_MS, PushBody, STAGGER_MS, barge_frame,
        barge_reach, knock_frame, stagger_frame, stagger_progress,
    },
    stage::{Point, Tween},
    tasks::Moment,
};

struct Barge {
    home: Point,
    reach: Point,
    length: f64,
    body: PushBody,
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum Fall {
    Lying,
    Felled,
    Reeling,
}

struct Stagger {
    from: Point,
    to: Point,
    fall: Fall,
    body: PushBody,
    has_landed: Cell<bool>,
}

impl PlayerSprite {
    fn push_body(&self, clip: Clip) -> PushBody {
        PushBody {
            art: Rc::clone(&self.art),
            facing: self.facing(),
            is_posed: self.has_animation(clip),
        }
    }

    #[must_use]
    pub fn can_stagger(&self) -> bool {
        self.has_animation(Clip::Stagger) || self.has_animation(Clip::Fall)
    }

    pub fn await_shove(&self) {
        self.standing.is_shoved.set(true);
    }

    fn land_shove(&self) {
        self.standing.is_shoved.set(false);
        self.act.held.set(None);
        let is_felled = self.is_visible() && !self.is_on_pitch();
        self.standing.is_felled.set(is_felled);
        if is_felled {
            self.play(Clip::Fall, Start::Kept);
        } else {
            self.update_status();
        }
    }

    #[must_use]
    pub fn barge(self: &Rc<Self>, target: Point) -> Moment {
        let contact = Moment::new();
        let home = self.position();
        self.face(home, target);
        let reach = Point::new(target.x - home.x, target.y - home.y);
        let barge = Barge {
            home,
            reach,
            length: reach.x * reach.x + reach.y * reach.y,
            body: self.push_body(Clip::Barge),
        };
        let is_able = barge.body.is_posed || self.has_animation(Clip::Block);
        let is_benched = self.is_down() || self.standing.dugout_pose.get().is_some();
        if is_benched || barge.length == 0.0 || !is_able {
            contact.fire();
            return contact;
        }
        self.play(Clip::Idle, Start::Fresh);
        let is_faded = self.stage().alpha(self.figure) < 1.0;
        self.standing.is_faded_after_barge.set(Some(is_faded));
        self.stage().set_alpha(self.figure, 1.0);
        self.stage().tween(self.lunge(barge, &contact));
        contact
    }

    fn lunge(self: &Rc<Self>, barge: Barge, contact: &Moment) -> Tween {
        let (this, met) = (Rc::clone(self), contact.clone());
        let lunge = Tween::count(0.0, BARGE_MS).duration(BARGE_MS);
        let lunge = lunge.on_update(move |elapsed| {
            this.show_barge(&barge, elapsed);
            if elapsed >= BARGE_CONTACT_MS {
                met.fire();
            }
        });
        let (this, met) = (Rc::clone(self), contact.clone());
        lunge.on_complete(move || {
            this.end_barge();
            met.fire();
        })
    }

    fn show_barge(&self, barge: &Barge, elapsed: f64) {
        let Barge {
            home,
            reach,
            length,
            body,
        } = barge;
        let at = self.position();
        let carried = ((at.x - home.x) * reach.x + (at.y - home.y) * reach.y) / length;
        let lunge = barge_reach(elapsed) - carried;
        let is_following = carried > 0.0;
        let offset = if is_following { lunge.max(0.0) } else { lunge };
        self.stage()
            .set_position(self.figure, reach.x * offset, reach.y * offset);
        let is_running = is_following && offset == 0.0;
        self.act
            .held
            .set((!is_running).then(|| barge_frame(body, elapsed)));
    }

    fn end_barge(&self) {
        self.stage().set_position(self.figure, 0.0, 0.0);
        self.act.held.set(None);
        if self.standing.is_faded_after_barge.take() == Some(true) {
            self.fade();
        }
    }

    fn fall_from_shove(&self) -> Fall {
        if self.act.clip.get() == Clip::Fall {
            Fall::Lying
        } else if self.is_down() || !self.is_on_pitch() {
            Fall::Felled
        } else {
            Fall::Reeling
        }
    }

    pub async fn animate_stagger(self: Rc<Self>, to: Point) -> Moved {
        let fall = self.fall_from_shove();
        self.stagger(to, fall).await?;
        self.land_shove();
        Ok(())
    }

    pub async fn stagger_into_crowd(self: Rc<Self>, to: Point) -> Moved {
        let fall = if self.act.clip.get() == Clip::Fall {
            Fall::Lying
        } else {
            Fall::Reeling
        };
        self.stagger(to, fall).await?;
        self.act.held.set(None);
        Ok(())
    }

    pub async fn knock_over(self: Rc<Self>, to: Point) -> Moved {
        self.stagger(to, Fall::Felled).await?;
        self.act.held.set(None);
        Ok(())
    }

    async fn stagger(self: &Rc<Self>, to: Point, fall: Fall) -> Moved {
        let from = self.position();
        if fall != Fall::Lying {
            self.face(to, from);
            self.play(Clip::Idle, Start::Fresh);
        }
        let stagger = Stagger {
            from,
            to,
            fall,
            body: self.push_body(Clip::Stagger),
            has_landed: Cell::new(false),
        };
        let duration = match fall {
            Fall::Felled => KNOCK_MS,
            Fall::Lying | Fall::Reeling => STAGGER_MS,
        };
        let this = Rc::clone(self);
        let reel = Tween::count(0.0, duration).duration(duration);
        let reel = reel.on_update(move |elapsed| this.show_stagger(&stagger, elapsed));
        self.stage().tween(reel).await?;
        self.set_position(to);
        if fall == Fall::Felled {
            self.play(Clip::Fall, Start::Kept);
        }
        Ok(())
    }

    fn show_stagger(&self, stagger: &Stagger, elapsed: f64) {
        let Stagger {
            from,
            to,
            fall,
            body,
            has_landed,
        } = stagger;
        let share = stagger_progress(elapsed / STAGGER_MS);
        self.set_position(Point::new(
            lerp(from.x, to.x, share),
            lerp(from.y, to.y, share),
        ));
        match fall {
            Fall::Lying => {}
            Fall::Reeling => self.act.held.set(Some(stagger_frame(body, elapsed))),
            Fall::Felled => {
                self.act.held.set(Some(knock_frame(body, elapsed)));
                if elapsed >= KNOCK_LAND_MS && !has_landed.replace(true) {
                    self.land();
                }
            }
        }
    }
}
