use alloc::{rc::Rc, vec::Vec};
use core::f64::consts::TAU;

use super::{
    Moved, PlayerSprite, Start,
    hover::{Entry, Hover},
};
use crate::{
    figures::{Clip, Pose},
    maths::{cos, hypot, lerp, sin},
    players::{
        motion::{DIVING_POSE, JumpStyle, LEANING_POSE, jump_duration, jump_pose},
        trail::BallTrail,
    },
    stage::{Point, Tween},
};

const THROW_MS: f64 = 650.0;
const HANGS_AT: f64 = 0.9;
const SPUN_BY: f64 = 0.74;
const DIVES_FROM: f64 = 0.82;
const TRAIL_MS: f64 = 420.0;
const RUN_IN_THE_AIR: u32 = 3;

struct Jump {
    from: Point,
    to: Point,
    style: JumpStyle,
    lean: f64,
    scale: f64,
    air: Option<Pose>,
}

struct Tumble {
    from: Point,
    to: Point,
    apex: f64,
    centre: f64,
    trail: Rc<BallTrail>,
}

impl PlayerSprite {
    pub async fn animate_jump(self: Rc<Self>, path: Vec<Point>, style: JumpStyle) -> Moved {
        let Some(to) = path.last().copied() else {
            return Ok(());
        };
        if self.show.device().has_reduced_motion {
            return self.animate_movement(path, None).await;
        }
        let jump = self.jump_to(to, style);
        let scale = jump.scale;
        self.set_flying(true);
        self.play(Clip::Idle, Start::Fresh);
        let duration = jump_duration(style);
        let this = Rc::clone(&self);
        let flight = Tween::count(0.0, duration).duration(duration);
        let flight = flight.on_update(move |elapsed| this.show_jump(&jump, elapsed));
        self.stage().tween(flight).await?;
        self.act.held.set(None);
        let (stage, figure) = (self.stage(), self.figure);
        stage.set_position(figure, 0.0, 0.0);
        stage.set_angle(figure, 0.0);
        stage.set_scale(figure, scale);
        self.set_flying(false);
        Ok(())
    }

    fn jump_to(&self, to: Point, style: JumpStyle) -> Jump {
        let from = self.position();
        self.face(from, to);
        let last = self.art.count(Clip::Run).saturating_sub(1);
        let air = Pose::new(Clip::Run, self.facing(), last.min(RUN_IN_THE_AIR));
        Jump {
            from,
            to,
            style,
            lean: if to.x >= from.x { 1.0 } else { -1.0 },
            scale: self.stage().scale(self.figure).x,
            air: self.has_animation(Clip::Run).then_some(air),
        }
    }

    fn show_jump(&self, jump: &Jump, elapsed: f64) {
        let Jump {
            from,
            to,
            style,
            lean,
            scale,
            air,
        } = jump;
        let pose = jump_pose(*style, elapsed);
        self.set_position(Point::new(
            lerp(from.x, to.x, pose.progress),
            lerp(from.y, to.y, pose.progress),
        ));
        let (stage, figure) = (self.stage(), self.figure);
        stage.set_position(figure, 0.0, -pose.lift);
        stage.set_angle(figure, lean * pose.tilt);
        stage.set_scale_xy(
            figure,
            scale * (1.0 + 0.09 * pose.squash),
            scale * (1.0 - 0.13 * pose.squash),
        );
        self.act.held.set(air.filter(|_| pose.is_airborne));
    }

    pub(super) fn leave_trail(&self, lifetime: f64) -> Rc<BallTrail> {
        let new = || Rc::new(BallTrail::new(&self.show));
        let trail = Rc::clone(self.trail.get_or_init(new));
        trail.set_lifetime(lifetime);
        trail
    }

    pub(super) fn apex_of(from: Point, to: Point) -> f64 {
        (hypot(to.x - from.x, to.y - from.y) * 0.4).clamp(30.0, 70.0)
    }

    pub async fn animate_throw(self: Rc<Self>, path: Vec<Point>) -> Moved {
        let Some(to) = path.last().copied() else {
            return Ok(());
        };
        let trail = self.leave_trail(TRAIL_MS);
        self.set_flying(true);
        let from = self.position();
        self.face(from, to);
        let apex = Self::apex_of(from, to);
        let tumble = Tumble {
            from,
            to,
            apex,
            centre: self.head_y.get() / 2.0,
            trail: Rc::clone(&trail),
        };
        trail.start_flight(Point::new(from.x, from.y + tumble.centre));
        let this = Rc::clone(&self);
        let flight = Tween::count(0.0, HANGS_AT).duration(THROW_MS * HANGS_AT);
        let flight = flight.on_update(move |share| this.show_tumble(&tumble, share));
        let flown = self.stage().tween(flight).await;
        trail.end_flight();
        flown?;
        self.hang(Hover {
            at: self.position(),
            to,
            lift: 4.0 * apex * HANGS_AT * (1.0 - HANGS_AT),
            sink: 0.0,
            entry: Entry::Tumbled,
        });
        Ok(())
    }

    fn dive_pose(&self, share: f64) -> Option<Pose> {
        let index = if share < DIVES_FROM {
            LEANING_POSE
        } else {
            DIVING_POSE
        };
        let is_diving = share >= SPUN_BY && self.has_animation(Clip::Plant);
        is_diving.then(|| Pose::new(Clip::Plant, self.facing(), index))
    }

    fn show_tumble(&self, tumble: &Tumble, share: f64) {
        let Tumble {
            from,
            to,
            apex,
            centre,
            trail,
        } = tumble;
        let turn = TAU * (share / SPUN_BY).min(1.0);
        let lift = -4.0 * apex * share * (1.0 - share);
        let at = Point::new(lerp(from.x, to.x, share), lerp(from.y, to.y, share));
        self.set_position(at);
        self.lift_markers(-lift);
        self.act.held.set(self.dive_pose(share));
        let stage = self.stage();
        stage.set_rotation(self.figure, if turn < TAU { turn } else { 0.0 });
        stage.set_position(
            self.figure,
            centre * sin(turn),
            lift + centre * (1.0 - cos(turn)),
        );
        trail.add_point(Point::new(at.x, at.y + lift + centre));
    }
}
