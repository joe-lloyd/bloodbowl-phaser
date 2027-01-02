use alloc::{rc::Rc, vec::Vec};

use super::{Moved, PlayerSprite, Start};
use crate::{
    figures::{Clip, Pose},
    maths::{hypot, lerp},
    players::{
        effects::kick_up_turf,
        motion::{
            DodgeMotion, LOOP_MS, LYING_POSE, PLANT_MS, PLANTED_MS, loop_pose, plant_hop,
            plant_pose,
        },
        trail::BallTrail,
    },
    stage::{Point, Tween},
};

const TRAIL_MS: f64 = 950.0;
const BODY_ABOVE_GROUND: f64 = 15.0;
const BODY_IN_PICTURE: f64 = 18.5;
const TURF_SPREAD: f64 = 2.2;

struct Loop {
    from: Point,
    to: Point,
    ground: f64,
    apex: f64,
    trail: Rc<BallTrail>,
}

impl PlayerSprite {
    pub async fn animate_loop(self: Rc<Self>, path: Vec<Point>) -> Moved {
        let from = self.position();
        let to = path.last().copied().unwrap_or(from);
        self.face(from, to);
        let ground = hypot(to.x - from.x, 2.0 * (to.y - from.y));
        let may_loop = self.has_animation(Clip::Loop) && !self.show.device().has_reduced_motion;
        if ground < 1.0 || !may_loop {
            return self.animate_throw(path).await;
        }
        let trail = self.leave_trail(TRAIL_MS);
        let flight = Loop {
            from,
            to,
            ground,
            apex: Self::apex_of(from, to),
            trail: Rc::clone(&trail),
        };
        self.set_flying(true);
        trail.start_flight(Point::new(from.x, from.y - BODY_ABOVE_GROUND));
        let this = Rc::clone(&self);
        let count = Tween::count(0.0, LOOP_MS).duration(LOOP_MS);
        let count = count.on_update(move |elapsed| this.show_loop(&flight, elapsed));
        let flown = self.stage().tween(count).await;
        trail.end_flight();
        flown?;
        self.touch_down();
        Ok(())
    }

    fn touch_down(&self) {
        self.act.held.set(None);
        self.stage().set_position(self.figure, 0.0, 0.0);
        self.lift_markers(0.0);
        self.set_flying(false);
    }

    fn show_loop(&self, flight: &Loop, elapsed: f64) {
        let Loop {
            from,
            to,
            ground,
            apex,
            trail,
        } = flight;
        let pose = loop_pose(elapsed, *apex);
        let share = pose.share + pose.ahead / ground;
        let at = Point::new(lerp(from.x, to.x, share), lerp(from.y, to.y, share));
        self.set_position(at);
        let drop = BODY_IN_PICTURE - BODY_ABOVE_GROUND;
        self.stage()
            .set_position(self.figure, 0.0, drop - pose.lift);
        self.lift_markers(pose.lift);
        let frame = Pose::new(Clip::Loop, self.facing(), pose.frame);
        self.act.held.set(Some(frame));
        trail.add_point(Point::new(at.x, at.y - pose.lift - BODY_ABOVE_GROUND));
    }

    fn lift_markers(&self, lift: f64) {
        self.markers
            .move_to_head(self.stage(), self.head_offset() - lift);
    }

    pub async fn face_plant(self: Rc<Self>) -> Moved {
        if !self.has_animation(Clip::Plant) {
            let (here, spill) = (self.position(), DodgeMotion::spill(-self.head_offset()));
            return self.animate_movement(Vec::from([here]), Some(spill)).await;
        }
        let this = Rc::clone(&self);
        self.stage().after(PLANTED_MS, move || this.hit_the_grass());
        let this = Rc::clone(&self);
        let count = Tween::count(0.0, PLANT_MS).duration(PLANT_MS);
        let count = count.on_update(move |elapsed| this.show_plant(elapsed));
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
