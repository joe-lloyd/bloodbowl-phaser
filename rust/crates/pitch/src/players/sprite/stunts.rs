use alloc::{rc::Rc, vec::Vec};

use super::{
    Moved, PlayerSprite,
    hover::{Entry, Hover},
};
use crate::{
    figures::{Clip, Pose},
    maths::{hypot, lerp},
    players::{
        motion::{LOOP_MS, loop_pose},
        trail::BallTrail,
    },
    stage::{Point, Tween},
};

const TRAIL_MS: f64 = 950.0;
const BODY_ABOVE_GROUND: f64 = 15.0;
const BODY_IN_PICTURE: f64 = 18.5;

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
        let (trail, apex) = (self.leave_trail(TRAIL_MS), Self::apex_of(from, to));
        let flight = Loop {
            from,
            to,
            ground,
            apex,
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
        self.hang(Hover {
            at: self.position(),
            to,
            lift: loop_pose(LOOP_MS, apex).lift,
            sink: BODY_IN_PICTURE - BODY_ABOVE_GROUND,
            entry: Entry::Looped,
        });
        Ok(())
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
}
