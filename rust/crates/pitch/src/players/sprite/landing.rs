use alloc::{rc::Rc, vec::Vec};

use super::{
    Moved, PlayerSprite, Start,
    hover::{Entry, Hover},
};
use crate::{
    figures::{Clip, Pose},
    maths::lerp,
    players::{
        effects::kick_up_turf,
        motion::{
            DIVE_MS, DodgeMotion, LYING_POSE, PLANT_MS, PLANTED_MS, SETTLE_MS, flip_to_feet,
            height_left, plant_hop, plant_pose, rising_pose,
        },
    },
    stage::{Point, Tween},
};

const TURF_SPREAD: f64 = 2.2;

impl PlayerSprite {
    pub(super) fn hang(&self, hover: Hover) {
        self.hover.set(Some(hover));
    }

    #[must_use]
    pub fn is_hanging(&self) -> bool {
        self.hover.get().is_some()
    }

    pub fn stop_hanging(&self) {
        if let Some(hover) = self.hover.take() {
            self.set_position(hover.to);
            self.touch_down();
        }
    }

    pub(super) fn touch_down(&self) {
        self.act.held.set(None);
        self.stage().set_position(self.figure, 0.0, 0.0);
        self.lift_markers(0.0);
        self.set_flying(false);
    }

    pub(super) fn lift_markers(&self, lift: f64) {
        self.markers
            .move_to_head(self.stage(), self.head_offset() - lift);
    }

    fn sink(&self, hover: Hover, share: f64) {
        let Hover {
            at, to, lift, sink, ..
        } = hover;
        self.set_position(Point::new(lerp(at.x, to.x, share), lerp(at.y, to.y, share)));
        let lift = lift * height_left(share);
        self.stage().set_position(self.figure, 0.0, sink - lift);
        self.lift_markers(lift);
    }

    pub async fn land_on_feet(self: Rc<Self>) -> Moved {
        let Some(hover) = self.hover.take() else {
            return Ok(());
        };
        let this = Rc::clone(&self);
        let settle = Tween::count(0.0, 1.0).duration(SETTLE_MS);
        let settle = settle.on_update(move |share| this.show_settle(hover, share));
        self.stage().tween(settle).await?;
        self.touch_down();
        Ok(())
    }

    fn show_settle(&self, hover: Hover, share: f64) {
        self.sink(hover, share);
        let pose = match hover.entry {
            Entry::Looped => Some((Clip::Loop, flip_to_feet(share))),
            Entry::Tumbled if self.has_animation(Clip::Plant) => {
                rising_pose(share).map(|index| (Clip::Plant, index))
            }
            Entry::Tumbled => None,
        };
        let pose = pose.map(|(clip, index)| Pose::new(clip, self.facing(), index));
        self.act.held.set(pose);
    }

    async fn dive(self: &Rc<Self>, hover: Hover) -> Moved {
        let this = Rc::clone(self);
        let dive = Tween::count(0.0, 1.0).duration(DIVE_MS);
        let dive = dive.on_update(move |share| this.sink(hover, share));
        self.stage().tween(dive).await
    }

    pub async fn face_plant(self: Rc<Self>) -> Moved {
        let hover = self.hover.take();
        if let Some(hover) = hover {
            self.dive(hover).await?;
            self.touch_down();
        }
        if !self.has_animation(Clip::Plant) {
            let (here, spill) = (self.position(), DodgeMotion::spill(-self.head_offset()));
            return self.animate_movement(Vec::from([here]), Some(spill)).await;
        }
        let from = if hover.is_some() { PLANTED_MS } else { 0.0 };
        self.plant_from(from).await
    }

    async fn plant_from(self: &Rc<Self>, from: f64) -> Moved {
        let (this, that) = (Rc::clone(self), Rc::clone(self));
        self.stage()
            .after(PLANTED_MS - from, move || this.hit_the_grass());
        self.show_plant(from);
        let count = Tween::count(from, PLANT_MS).duration(PLANT_MS - from);
        let count = count.on_update(move |elapsed| that.show_plant(elapsed));
        self.stage().tween(count).await?;
        self.act.held.set(None);
        self.stage().set_position(self.figure, 0.0, 0.0);
        self.play(Clip::Fall, Start::Kept);
        let lying = Pose::new(Clip::Plant, self.facing(), LYING_POSE);
        self.act.lying.set(Some(lying));
        Ok(())
    }

    fn show_plant(&self, elapsed: f64) {
        let pose = Pose::new(Clip::Plant, self.facing(), plant_pose(elapsed));
        self.act.held.set(Some(pose));
        self.stage()
            .set_position(self.figure, 0.0, -plant_hop(elapsed));
    }

    fn hit_the_grass(&self) {
        if self.is_visible() {
            let depth = self.stage().depth(self.node) + 1.0;
            kick_up_turf(self.stage(), self.position(), (TURF_SPREAD, depth));
            self.land();
        }
    }
}
