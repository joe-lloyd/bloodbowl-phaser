use alloc::{borrow::ToOwned as _, collections::BTreeMap, rc::Rc, vec, vec::Vec};
use core::cell::RefCell;

use domain::{
    events::{Event, SkillOutcome},
    ids::PlayerId,
};

use crate::{
    camera::CameraController,
    players::Players,
    show::{Show, on},
    stage::{Ease, Font, Node, Paint, Point, Prop, Shadow, Stage, Stroke, TextStyle, Tween},
};

const DEPTH: f64 = 20_000.0;
const FONT_PX: f64 = 36.0;
const MIN_SCREEN_PX: f64 = 22.0;
const TEXT_HEIGHT: f64 = 50.0;
const ABOVE_HEAD: f64 = 22.0;
const BELOW_FEET: f64 = 10.0;
const STACK_GAP: f64 = 40.0;
const FADE_MS: f64 = 300.0;
const APPEAR_MS: f64 = 120.0;
const INK: u32 = 0x000c_0d10;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Motion {
    Punch,
    Drop,
}

struct Spot {
    head: Point,
    feet: Point,
    zoom: f64,
    top_edge: f64,
    stacked: u32,
}

struct Placement {
    at: Point,
    scale: f64,
    origin: f64,
}

pub static QUIET: core::sync::atomic::AtomicBool = core::sync::atomic::AtomicBool::new(false);

pub struct Callouts {
    show: Show,
    players: Rc<Players>,
    camera: Rc<CameraController>,
    on_player: RefCell<BTreeMap<PlayerId, u32>>,
}

struct CalloutStyle {
    ink: Paint,
    hold_ms: f64,
}

impl Motion {
    const fn style(self) -> CalloutStyle {
        match self {
            Self::Punch => CalloutStyle {
                ink: Paint::solid(0x00f5_c542),
                hold_ms: 1500.0,
            },
            Self::Drop => CalloutStyle {
                ink: Paint::solid(0x00e0_453a),
                hold_ms: 1800.0,
            },
        }
    }
}

fn place(spot: &Spot) -> Placement {
    let scale = (MIN_SCREEN_PX / (FONT_PX * spot.zoom)).max(1.0);
    let lift = f64::from(spot.stacked) * STACK_GAP * scale;
    let above = spot.head.y - ABOVE_HEAD * scale - lift;
    if above - TEXT_HEIGHT * scale >= spot.top_edge {
        return Placement {
            at: Point::new(spot.head.x, above),
            scale,
            origin: 1.0,
        };
    }
    Placement {
        at: Point::new(spot.feet.x, spot.feet.y + BELOW_FEET * scale + lift),
        scale,
        origin: 0.0,
    }
}

fn letters(motion: Motion, scale: f64) -> TextStyle {
    TextStyle {
        font: Font {
            family: "Anton, Impact, sans-serif".to_owned(),
            size: FONT_PX,
            ..Font::default()
        },
        paint: motion.style().ink,
        stroke: Some(Stroke::new(6.0, INK, 1.0)),
        shadow: Some(Shadow {
            offset: Point::new(0.0, 4.0),
            paint: Paint::solid(INK),
        }),
        resolution: (2.0 * scale).min(4.0),
        ..TextStyle::default()
    }
}

fn step(text: Node, goals: &[(Prop, f64)], (ms, ease): (f64, Ease)) -> Tween {
    let tween = goals
        .iter()
        .fold(Tween::of(text), |tween, (prop, to)| tween.to(*prop, *to));
    tween.duration(ms).ease(ease)
}

fn steady(text: Node, motion: Motion) -> Vec<Tween> {
    vec![
        step(text, &[(Prop::Alpha, 1.0)], (APPEAR_MS, Ease::Linear)),
        step(
            text,
            &[(Prop::Alpha, 1.0)],
            (motion.style().hold_ms, Ease::Linear),
        ),
        step(text, &[(Prop::Alpha, 0.0)], (FADE_MS, Ease::Linear)),
    ]
}

fn lively(text: Node, motion: Motion) -> Vec<Tween> {
    let shake = |x: f64| step(text, &[(Prop::X, x)], (50.0, Ease::Linear));
    let (mut steps, rest, end) = match motion {
        Motion::Drop => {
            let land = [(Prop::Alpha, 1.0), (Prop::Y, 0.0)];
            let mut steps = vec![step(text, &land, (145.0, Ease::QuadIn))];
            steps.extend([-5.0, 5.0, -3.0, 2.0, 0.0].map(shake));
            (steps, 0.0, 10.0)
        }
        Motion::Punch => {
            let hit = [(Prop::Alpha, 1.0), (Prop::Scale, 1.1), (Prop::Angle, -2.0)];
            let settle = [(Prop::Scale, 1.0), (Prop::Angle, 0.0)];
            let steps = vec![
                step(text, &hit, (130.0, Ease::CubicOut)),
                step(text, &settle, (110.0, Ease::SineInOut)),
            ];
            (steps, -10.0, -24.0)
        }
    };
    steps.push(step(
        text,
        &[(Prop::Y, rest)],
        (motion.style().hold_ms, Ease::SineInOut),
    ));
    let leave = [(Prop::Alpha, 0.0), (Prop::Y, end)];
    steps.push(step(text, &leave, (FADE_MS, Ease::QuadIn)));
    steps
}

fn holder(stage: &Stage, placement: &Placement) -> Node {
    let holder = stage.container(stage.world());
    stage.set_position(holder, placement.at.x, placement.at.y);
    stage.set_scale(holder, placement.scale);
    stage.set_depth(holder, DEPTH);
    holder
}

fn callout_text(
    stage: &Stage,
    (holder, skill, motion, placement): (Node, &str, Motion, &Placement),
) -> Node {
    let text = stage.text(holder, skill, &letters(motion, placement.scale));
    stage.set_origin(text, 0.5, placement.origin);
    stage.set_alpha(text, 0.0);
    text
}

impl Callouts {
    pub fn install(show: &Show, players: &Rc<Players>, camera: &Rc<CameraController>) {
        let callouts = Rc::new(Self {
            show: show.clone(),
            players: Rc::clone(players),
            camera: Rc::clone(camera),
            on_player: RefCell::default(),
        });
        let this = Rc::clone(&callouts);
        on!(show, Callouts, Event::SkillTriggered(used) => {
            if QUIET.load(core::sync::atomic::Ordering::Relaxed) { return; }
            let motion = match used.outcome {
                Some(SkillOutcome::Passed | SkillOutcome::Used) => Motion::Punch,
                Some(SkillOutcome::Failed) => Motion::Drop,
                None => return,
            };
            this.call_out(used.player, &used.skill, motion);
        });
        let this = callouts;
        on!(show, Callouts, Event::ActivationRollPassed(roll) => {
            if QUIET.load(core::sync::atomic::Ordering::Relaxed) { return; }
            this.call_out(roll.player, &roll.skill, Motion::Punch);
        });
    }

    fn call_out(self: &Rc<Self>, player: PlayerId, skill: &str, motion: Motion) {
        let (this, skill) = (Rc::clone(self), skill.to_uppercase());
        let dice = self.show.playback().dice();
        self.show.stage().spawn(async move {
            dice.landed().await;
            this.float(player, &skill, motion).await;
        });
    }

    fn spot(&self, player: PlayerId, stacked: u32) -> Option<Spot> {
        let sprite = self.players.sprite(player)?;
        let feet = sprite.position();
        let (eye, ratio) = (self.show.stage().camera(), self.show.device().pixel_ratio);
        let top = self.camera.clear_area_now().top * ratio;
        Some(Spot {
            head: Point::new(feet.x, feet.y + sprite.head_offset()),
            feet,
            zoom: eye.zoom() / ratio,
            top_edge: eye.world_point(Point::new(0.0, top)).y,
            stacked,
        })
    }

    fn stack(&self, player: PlayerId, change: i32) -> u32 {
        let mut stacks = self.on_player.borrow_mut();
        let stacked = stacks.entry(player).or_default();
        let before = *stacked;
        *stacked = stacked.saturating_add_signed(change);
        before
    }

    async fn float(&self, player: PlayerId, skill: &str, motion: Motion) {
        let stacked = self.on_player.borrow().get(&player).copied();
        let Some(spot) = self.spot(player, stacked.unwrap_or_default()) else {
            return;
        };
        self.stack(player, 1);
        let (stage, placement) = (self.show.stage(), place(&spot));
        let holder = holder(stage, &placement);
        let text = callout_text(stage, (holder, skill, motion, &placement));
        let steps = self.steps((stage, text, motion));
        let ended = stage.chain(steps).await;
        if ended.is_ok() {
            stage.destroy(holder);
        }
        self.stack(player, -1);
    }

    fn steps(&self, (stage, text, motion): (&Stage, Node, Motion)) -> Vec<Tween> {
        if self.show.device().has_reduced_motion {
            return steady(text, motion);
        }
        match motion {
            Motion::Drop => stage.set_y(text, -24.0),
            Motion::Punch => {
                stage.set_scale(text, 0.62);
                stage.set_angle(text, -6.0);
            }
        }
        lively(text, motion)
    }
}
