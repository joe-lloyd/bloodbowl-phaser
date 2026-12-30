use alloc::rc::Rc;
use core::cell::{Cell, RefCell};

use domain::state::words::Status;

use super::{
    carry::{BED, CarryPath, CarryPose, ON_BED, PATIENT_LIFT, SLOT},
    medic::{Medic, MedicClip},
    routes::{Bearing, walking_steps},
};
use crate::{
    ground::CrewRoom,
    maths::lerp,
    playback::race,
    players::{PLAYER_DEPTH, PlayerSprite},
    show::{Kit, Show},
    stage::{
        Font, Node, Paint, Pen, Playing, Point, Prop, Repeat, Size, Stage, Stroke, TextStyle, Tween,
    },
    tasks::Moment,
};

const BLOOD_DEPTH: f64 = 6.0;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(super) enum PitchExit {
    Walk,
    KnockedOut,
    Injured,
    Dead,
}

pub(super) struct Exit {
    pub(super) show: Show,
    pub(super) crew_room: Rc<CrewRoom>,
    pub(super) sprite: Rc<PlayerSprite>,
    pub(super) route: alloc::vec::Vec<Point>,
    pub(super) manner: PitchExit,
    pub(super) kit: Kit,
    pub(super) abort: Moment,
}

struct Transport {
    show: Show,
    prop: Node,
    deck: Node,
    medics: [Rc<Medic>; 2],
    stars: Option<Node>,
    patient: Rc<PlayerSprite>,
    exit: PitchExit,
    drawn: Cell<Option<Point>>,
}

type Journey = RefCell<Option<(Rc<Transport>, Playing)>>;

pub(super) const fn pitch_exit_for(status: Status) -> PitchExit {
    match status {
        Status::Ko => PitchExit::KnockedOut,
        Status::Injured => PitchExit::Injured,
        Status::Dead => PitchExit::Dead,
        Status::Active | Status::Prone | Status::Removed | Status::Reserve | Status::Stunned => {
            PitchExit::Walk
        }
    }
}

pub(super) async fn play_pitch_exit(exit: Exit) {
    if exit.route.len() < 2 || exit.abort.has_passed() {
        return;
    }
    let journey = Journey::default();
    race(run_exit(&exit, &journey), exit.abort.clone()).await;
    exit.show.stage().kill_tweens_of(exit.sprite.node());
    if let Some((transport, counter)) = journey.take() {
        counter.stop();
        transport.leave();
    }
}

async fn run_exit(exit: &Exit, journey: &Journey) {
    if exit.manner == PitchExit::Walk {
        let walk = Rc::clone(&exit.sprite).animate_movement(walking_steps(&exit.route), None);
        let is_done = walk.await.is_ok();
        debug_assert!(
            is_done || exit.abort.has_passed(),
            "A walk ends in the dugout"
        );
        return;
    }
    be_carried(exit, journey).await;
}

async fn be_carried(exit: &Exit, journey: &Journey) {
    let Exit { sprite, route, .. } = exit;
    let (Some(path), Some(from), Some(to)) = (CarryPath::along(route), route.first(), route.last())
    else {
        return;
    };
    if exit.manner == PitchExit::Injured {
        leave_blood(exit.show.stage(), *from);
    }
    let transport = Rc::new(Transport::call(exit, *to));
    transport.show(&path.pose(0.0));
    let duration = path.duration();
    let carried = Rc::clone(&transport);
    let count = Tween::count(0.0, duration).duration(duration);
    let count = count.on_update(move |time| carried.show(&path.pose(time)));
    let counter = exit.show.stage().tween(count);
    journey.replace(Some((transport, counter.clone())));
    if counter.await.is_ok() {
        sprite.set_position(*to);
        sprite.set_visible(true);
    }
}

const fn carrier_depth(y: f64, lift: f64) -> f64 {
    PLAYER_DEPTH + y - lift
}

impl Transport {
    fn call(exit: &Exit, at: Point) -> Self {
        let stage = exit.show.stage();
        let prop = stage.container(stage.world());
        let (offset, size, alpha) = if exit.manner == PitchExit::Dead {
            (6.0, Size::new(70.0, 22.0), 0.4)
        } else {
            (4.0, Size::new(66.0, 20.0), 0.35)
        };
        let shadow = stage.ellipse(prop, size);
        stage.set_position(shadow, 0.0, offset);
        stage.set_fill_style(shadow, 0, alpha);
        let deck = stage.graphics(prop);
        stage.set_position(prop, at.x, at.y);
        let medic = |index| Medic::call((&exit.show, &exit.crew_room), (index, exit.kit));
        let is_out_cold = exit.manner == PitchExit::KnockedOut;
        Self {
            prop,
            deck,
            medics: [medic(0), medic(1)],
            stars: is_out_cold.then(|| seeing_stars(stage, &exit.sprite)),
            patient: Rc::clone(&exit.sprite),
            exit: exit.manner,
            drawn: Cell::default(),
            show: exit.show.clone(),
        }
    }

    fn stage(&self) -> &Stage {
        self.show.stage()
    }

    fn leave(&self) {
        self.stage().destroy(self.prop);
        for medic in &self.medics {
            medic.leave();
        }
        if let Some(stars) = self.stars {
            self.stage().kill_tweens_of(stars);
            self.stage().destroy(stars);
        }
    }

    fn show(&self, pose: &CarryPose) {
        let (stage, leg) = (self.stage(), &pose.leg);
        if self.drawn.replace(Some(leg.from)) != Some(leg.from) {
            stage.draw(self.deck, |pen| {
                pen.clear();
                match self.exit {
                    PitchExit::Dead => draw_coffin(pen, &leg.bearing),
                    PitchExit::Injured => draw_stretcher(pen, (&leg.bearing, 0x00f3_efe6)),
                    PitchExit::KnockedOut | PitchExit::Walk => {
                        draw_stretcher(pen, (&leg.bearing, 0x009a_9488));
                    }
                }
                if self.exit == PitchExit::Injured {
                    draw_cross(pen, &leg.bearing);
                }
            });
        }
        let at = Point::new(
            lerp(leg.from.x, leg.to.x, pose.share),
            lerp(leg.from.y, leg.to.y, pose.share),
        );
        let lift = if self.exit == PitchExit::Dead {
            0.0
        } else {
            PATIENT_LIFT + 1.0
        };
        stage.set_position(self.prop, at.x, at.y);
        stage.set_depth(self.prop, carrier_depth(at.y, lift));
        let drop = pose.track().map_or(0.0, |track| track.bed);
        stage.set_y(self.deck, -BED - drop);
        self.place_medics(at, pose);
        if pose.clip != MedicClip::Dash {
            self.place_patient(at, pose);
        }
    }

    fn place_medics(&self, at: Point, pose: &CarryPose) {
        let leg = &pose.leg;
        let facing = if pose.clip == MedicClip::Dash {
            leg.outbound
        } else {
            leg.home
        };
        for (medic, slot) in self.medics.iter().zip([SLOT, -SLOT]) {
            let offset = leg.bearing.project(slot, 0.0);
            let spot = Point::new(at.x + offset.x, at.y + offset.y);
            medic.carry(spot, (pose.clip, facing, pose.frame));
        }
    }

    fn place_patient(&self, at: Point, pose: &CarryPose) {
        let is_boxed = pose.clip == MedicClip::Run || pose.frame >= ON_BED;
        if self.exit == PitchExit::Dead && is_boxed {
            return self.patient.set_visible(false);
        }
        let track = pose.track();
        let across = track.map_or(0.0, |track| track.across);
        let up = track.map_or(PATIENT_LIFT, |track| track.up);
        let offset = pose.leg.bearing.project(0.0, across);
        let spot = Point::new(at.x + offset.x, at.y + offset.y - up);
        self.patient.set_facing(pose.leg.home);
        self.patient.set_position(spot);
        if let Some(stars) = self.stars {
            let above = spot.y + self.patient.head_offset() - 4.0;
            self.stage().set_position(stars, spot.x, above);
            self.stage().set_depth(stars, PLAYER_DEPTH + spot.y + 1.0);
        }
    }
}

fn draw_stretcher(pen: &mut Pen, (bearing, cloth): (&Bearing, u32)) {
    pen.line_style(4.0, 0x005b_3a1e, 1.0);
    for side in [-8.0, 8.0] {
        pen.line_between(bearing.project(-40.0, side), bearing.project(40.0, side));
    }
    pen.fill_style(cloth, 1.0);
    pen.fill_points(&rectangle(bearing, (34.0, 9.0)));
}

fn draw_cross(pen: &mut Pen, bearing: &Bearing) {
    pen.fill_style(0x00d0_021b, 1.0);
    pen.fill_points(&rectangle(bearing, (9.0, 3.0)));
    pen.fill_points(&rectangle(bearing, (3.0, 9.0)));
}

fn rectangle(bearing: &Bearing, (along, across): (f64, f64)) -> [Point; 4] {
    [
        (-along, -across),
        (along, -across),
        (along, across),
        (-along, across),
    ]
    .map(|(along, across)| bearing.project(along, across))
}

fn draw_coffin(pen: &mut Pen, bearing: &Bearing) {
    let lid = [
        (-38.0, -8.0),
        (-24.0, -13.0),
        (32.0, -13.0),
        (38.0, 0.0),
        (32.0, 13.0),
        (-24.0, 13.0),
    ];
    let lid = lid.map(|(along, across)| bearing.project(along, across));
    pen.fill_style(0x004a_2d16, 1.0);
    pen.fill_points(&lid);
    pen.line_style(2.0, 0x0024_150a, 1.0);
    pen.stroke_points(&lid);
    pen.line_style(3.0, 0x00d9_c7a0, 1.0);
    pen.line_between(bearing.project(-12.0, 0.0), bearing.project(12.0, 0.0));
    pen.line_between(bearing.project(0.0, -7.0), bearing.project(0.0, 7.0));
}

fn seeing_stars(stage: &Stage, sprite: &PlayerSprite) -> Node {
    let style = TextStyle {
        font: Font {
            size: 13.0,
            ..Font::default()
        },
        paint: Paint::solid(0x00ff_d84a),
        stroke: Some(Stroke::new(3.0, 0, 1.0)),
        ..TextStyle::default()
    };
    let stars = stage.text(stage.world(), "★ ✦ ★", &style);
    let at = sprite.position();
    stage.set_origin(stars, 0.5, 0.5);
    stage.set_position(stars, at.x, at.y + sprite.head_offset() - 4.0);
    stage.set_depth(stars, sprite.depth() + 1.0);
    let sway = Tween::of(stars).from_to(Prop::Angle, -12.0, 12.0);
    stage.tween(sway.duration(300.0).yoyo().repeat(Repeat::Forever));
    stars
}

fn leave_blood(stage: &Stage, at: Point) {
    let blood = stage.graphics(stage.world());
    stage.set_depth(blood, BLOOD_DEPTH);
    stage.draw(blood, |pen| {
        pen.fill_style(0x008a_0b0b, 0.85);
        pen.fill_ellipse((at.x, at.y), Size::new(34.0, 13.0));
        pen.fill_ellipse((at.x + 16.0, at.y + 4.0), Size::new(10.0, 5.0));
        pen.fill_ellipse((at.x - 15.0, at.y - 3.0), Size::new(8.0, 4.0));
    });
    let dry = Tween::of(blood).to(Prop::Alpha, 0.0).delay(3500.0);
    stage.tween(dry.duration(1200.0).then_destroy());
}
