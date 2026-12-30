use alloc::{format, rc::Rc, string::String};
use domain::{
    events::{CrowdAttacks, Event, PitchCue, PlayerPushedIntoCrowd},
    square::Square,
};

use super::{PLAYER_DEPTH, PlayerSprite, Players};
use crate::{
    camera::CameraController,
    figures::Facing,
    ground::CrewRoom,
    iso::grid_point_to_pixel,
    maths::{floor, lerp, whole},
    show::{Missing, Show, on},
    stage::{Node, Point, Prop, Size, Stage, Star, Stroke, TextureId, Tween},
    tasks::Stopped,
};

const ORC: &str = "crowd:orc";
const RUN: &[u8] = &[0, 2, 4, 6, 8, 10, 12, 14, 16, 18];
const BLOCK: &[u8] = &[0, 3, 5, 6, 7, 8, 9, 10, 12, 14];
const CHEER: &[u8] = &[0, 3, 6, 9, 12, 15, 18];
const RUN_MS: f64 = 560.0;
const WIND_UP_MS: f64 = 200.0;
const PUNCH_MS: f64 = 460.0;
const CHEER_MS: f64 = 800.0;
const FADE_MS: f64 = 220.0;
const TOTAL_MS: f64 = RUN_MS + PUNCH_MS + CHEER_MS + RUN_MS;
const START: f64 = 3.0;
const REACH: f64 = 0.8;

#[derive(Clone, Copy)]
struct Side {
    into: Square,
    outward: Square,
    to_crowd: Facing,
    to_pitch: Facing,
}

struct Pose {
    frame: String,
    distance: f64,
    alpha: f64,
}

fn frame(clip: &str, facing: Facing, (frames, progress): (&[u8], f64)) -> String {
    let count = u32::try_from(frames.len()).unwrap_or_default();
    let index = whole(floor(progress * f64::from(count)));
    let last = frames.len().saturating_sub(1);
    let at = usize::try_from(index).unwrap_or_default().min(last);
    let number = frames.get(at).copied().unwrap_or_default();
    format!("{clip}/{}/{number}", facing.word())
}

impl Side {
    fn of(show: &Show, push: &PlayerPushedIntoCrowd) -> Self {
        let (from, into) = (push.exit_square, push.into);
        let across = Square::new(from.x, into.y);
        let (outward, to_crowd, to_pitch) = if show.seen().format.layout.is_inside(across) {
            if into.x < from.x {
                (Square::new(-1, 0), Facing::W, Facing::E)
            } else {
                (Square::new(1, 0), Facing::E, Facing::W)
            }
        } else if into.y < from.y {
            (Square::new(0, -1), Facing::N, Facing::S)
        } else {
            (Square::new(0, 1), Facing::S, Facing::N)
        };
        Self {
            into,
            outward,
            to_crowd,
            to_pitch,
        }
    }

    fn spot(self, distance: f64) -> Point {
        grid_point_to_pixel(
            f64::from(self.into.x) + 0.5 + f64::from(self.outward.x) * distance,
            f64::from(self.into.y) + 0.5 + f64::from(self.outward.y) * distance,
        )
    }

    fn running(elapsed: f64, facing: Facing, progress: f64) -> Pose {
        Pose {
            frame: frame("run", facing, (RUN, (elapsed / 500.0) % 1.0)),
            distance: lerp(START, REACH, progress),
            alpha: (progress * RUN_MS / FADE_MS).min(1.0),
        }
    }

    fn pose(self, elapsed: f64) -> Pose {
        if elapsed < RUN_MS {
            return Self::running(elapsed, self.to_pitch, elapsed / RUN_MS);
        }
        let punch = elapsed - RUN_MS;
        if punch < PUNCH_MS {
            let drive = if punch < WIND_UP_MS {
                punch / WIND_UP_MS
            } else {
                (PUNCH_MS - punch) / (PUNCH_MS - WIND_UP_MS)
            };
            return Pose {
                frame: frame("block", self.to_pitch, (BLOCK, punch / PUNCH_MS)),
                distance: REACH - 0.3 * drive * drive,
                alpha: 1.0,
            };
        }
        let cheer = punch - PUNCH_MS;
        if cheer < CHEER_MS {
            return Pose {
                frame: frame("cheer", self.to_pitch, (CHEER, cheer / CHEER_MS)),
                distance: REACH,
                alpha: 1.0,
            };
        }
        let leave = (cheer - CHEER_MS).min(RUN_MS);
        Self::running(leave, self.to_crowd, 1.0 - leave / RUN_MS)
    }
}

fn draw(stage: &Stage, texture: TextureId) -> (Node, Node) {
    let orc = stage.container(stage.world());
    let shadow = stage.ellipse(orc, Size::new(40.0, 16.0));
    stage.set_fill_style(shadow, 0, 0.25);
    let sprite = stage.sprite(orc, texture, "run/n/0");
    stage.set_origin(sprite, 0.5, 0.625);
    stage.set_scale(sprite, 0.62);
    stage.set_alpha(orc, 0.0);
    (orc, sprite)
}

fn animate(show: &Show, side: Side, texture: TextureId) {
    let stage = show.stage();
    let (orc, figure) = draw(stage, texture);
    let playing = show.clone();
    let run = Tween::count(0.0, TOTAL_MS).duration(TOTAL_MS);
    let run = run.on_update(move |elapsed| {
        let stage = playing.stage();
        let pose = side.pose(elapsed);
        let at = side.spot(pose.distance);
        stage.set_frame(figure, &pose.frame);
        stage.set_position(orc, at.x, at.y);
        stage.set_alpha(orc, pose.alpha);
        stage.set_depth(orc, PLAYER_DEPTH + at.y);
    });
    let done = show.clone();
    stage.tween(run.on_complete(move || done.stage().destroy(orc)));
}

fn starburst(stage: &Stage, victim: &PlayerSprite) {
    let star = stage.star(
        stage.world(),
        Star {
            points: 8,
            inner: 9.0,
            outer: 24.0,
        },
    );
    let at = victim.position();
    stage.set_position(star, at.x, at.y + victim.head_offset() * 0.8);
    stage.set_fill_style(star, 0x00ff_f1a8, 1.0);
    stage.set_stroke_style(star, Stroke::new(3.0, 0x00d0_021b, 1.0));
    stage.set_depth(star, PLAYER_DEPTH + at.y + 60.0);
    stage.set_scale(star, 0.4);
    let burst = Tween::of(star)
        .to(Prop::Scale, 1.5)
        .to(Prop::Angle, 40.0)
        .to(Prop::Alpha, 0.0);
    stage.tween(burst.duration(320.0).then_destroy());
}

pub(crate) struct CrowdPunch {
    players: Rc<Players>,
    camera: Rc<CameraController>,
}

impl CrowdPunch {
    pub(crate) fn install(players: &Rc<Players>, camera: &Rc<CameraController>) {
        let show = &players.show;
        if !show.device().has_reduced_motion {
            let load = CrewRoom::load(show.clone(), ORC.into(), "/sprites/crowd/orc".into());
            show.stage()
                .spawn(async move { load.await.map_err(|Missing| Stopped) });
        }
        let punch = Rc::new(Self {
            players: Rc::clone(players),
            camera: Rc::clone(camera),
        });
        on!(show, Handlers, Event::CrowdAttacks(call) => punch.start(call));
    }

    fn start(self: &Rc<Self>, call: &CrowdAttacks) {
        let show = self.players.show.clone();
        let victim = self.players.sprite(call.player);
        let push = self.players.in_crowd.borrow().get(&call.player).cloned();
        let id = call.presentation_id.clone();
        let this = Rc::clone(self);
        self.players.show.stage().spawn(async move {
            let result = match victim.zip(push) {
                Some((sprite, push)) => this.attack(sprite, push).await,
                None => Ok(()),
            };
            show.acknowledge(&id);
            result
        });
    }

    async fn attack(
        &self,
        victim: Rc<PlayerSprite>,
        push: PlayerPushedIntoCrowd,
    ) -> Result<(), Stopped> {
        let show = &self.players.show;
        if show.device().has_reduced_motion || !victim.can_stagger() {
            show.stage().wait(800.0).await;
            return Ok(());
        }
        show.playback().dice().landed().await;
        victim.motion().await;
        let side = Side::of(show, &push);
        self.camera
            .keep_in_view(&[push.exit_square, side.into.plus(side.outward)]);
        if let Some(texture) = show.stage().texture(ORC) {
            animate(show, side, texture);
            show.stage().wait(RUN_MS - 140.0).await;
            victim.set_facing(side.to_crowd);
            show.stage().wait(140.0 + WIND_UP_MS).await;
        }
        show.tell(&Event::PitchCue(PitchCue::Contact));
        starburst(show.stage(), &victim);
        self.camera.shake(140.0, 0.005);
        victim.animate_stagger(side.spot(-0.4)).await
    }
}
