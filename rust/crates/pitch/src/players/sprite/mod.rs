mod air;
mod body;
mod deeds;
mod dress;
mod hover;
mod kicks;
mod landing;
mod pushes;
mod status;
mod steps;
mod stunts;

use alloc::{rc::Rc, string::String};
use core::cell::{Cell, OnceCell, RefCell};

use domain::{
    events::{Event, PitchCue},
    ids::PlayerId,
    rules::player_location::{PlayerBox, player_box_of},
    state::{player::Player, words::Status},
};

use self::{body::Body, hover::Hover};
use super::{
    looks::{Look, Wardrobe},
    markers::{Markers, Rings},
    motion::KNOCK_LAND_MS,
    trail::BallTrail,
};
use crate::{
    figures::{Clip, Facing, Figure, Pose, facing_for_step, index_of},
    playback::Drawing,
    show::{Motion, Show},
    stage::{HitArea, Node, Point, Stage},
    tasks::{Stopped, Task},
};

pub const PLAYER_DEPTH: f64 = 100.0;

const RAISED_DEPTH: f64 = 10_000.0;
const BEATS_PER_SECOND: f64 = 30.0;
const LONG_AGO_MS: f64 = 10_000.0;

pub(crate) type Moved = Result<(), Stopped>;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum DugoutPose {
    Standing,
    Lying,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Start {
    Fresh,
    Kept,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Stance {
    pub at: Point,
    pub facing: Facing,
}

pub struct QueuedMove(Rc<Cell<u32>>);

impl Drop for QueuedMove {
    fn drop(&mut self) {
        self.0.set(self.0.get().saturating_sub(1));
    }
}

struct Act {
    clip: Cell<Clip>,
    facing: Cell<Facing>,
    clock: Cell<f64>,
    began: Cell<f64>,
    land_at: Cell<f64>,
    held: Cell<Option<Pose>>,
    lying: Cell<Option<Pose>>,
    shown: Cell<Option<Pose>>,
    leaned_from: Cell<Option<Point>>,
    holds_next: Cell<bool>,
    phase: f64,
}

#[derive(Default)]
struct Standing {
    dugout_pose: Cell<Option<DugoutPose>>,
    is_shoved: Cell<bool>,
    is_felled: Cell<bool>,
    is_faded_after_barge: Cell<Option<bool>>,
    is_raised: Cell<bool>,
    is_flying: Cell<bool>,
    has_turn_border: Cell<bool>,
}

pub struct PlayerSprite {
    show: Show,
    id: PlayerId,
    number: i32,
    node: Node,
    figure: Node,
    rings: Rings,
    markers: Markers,
    art: Rc<Figure>,
    look: Look,
    key: String,
    grip_body: Option<String>,
    home_facing: Facing,
    body: RefCell<Option<Body>>,
    head_y: Cell<f64>,
    act: Act,
    standing: Standing,
    motion: RefCell<Option<Task>>,
    queued_moves: Rc<Cell<u32>>,
    trail: OnceCell<Rc<BallTrail>>,
    hover: Cell<Option<Hover>>,
}

const fn base_fps(clip: Clip) -> f64 {
    match clip {
        Clip::Run => 12.0,
        Clip::Fall | Clip::Pass => 14.0,
        Clip::Cheer => 10.0,
        Clip::Block => 16.0,
        Clip::Idle
        | Clip::Dodge
        | Clip::Swing
        | Clip::Spill
        | Clip::Barge
        | Clip::Stagger
        | Clip::Kick
        | Clip::Loop
        | Clip::Plant => 0.0,
    }
}

const fn motion_if(is_moving: bool) -> Motion {
    if is_moving {
        Motion::Moving
    } else {
        Motion::Still
    }
}

fn idle_phase(show: &Show) -> f64 {
    let beat = index_of(show.random() * BEATS_PER_SECOND);
    f64::from(beat) * 1000.0 / BEATS_PER_SECOND
}

impl PlayerSprite {
    #[must_use]
    pub fn new(show: &Show, player: &Player, stance: Stance) -> Rc<Self> {
        let stage = show.stage();
        let figures = show.figures();
        let game = show.seen();
        let team = game.find_team(player.team);
        let wardrobe = Wardrobe {
            figures: &figures,
            roster: team.map_or("", |team| &team.card.roster),
            kit: show.kit_of(player.team),
        };
        let outfit = wardrobe.dress(player);
        let node = stage.container(stage.world());
        stage.set_position(node, stance.at.x, stance.at.y);
        let rings = Rings::new(stage, node);
        let figure = stage.container(node);
        let markers = Markers::new(stage, node);
        let sprite = Rc::new(Self {
            id: player.id,
            number: player.card.number,
            node,
            figure,
            rings,
            markers,
            art: figures.figure(&outfit.look.model),
            key: outfit.look.texture_key(),
            look: outfit.look,
            grip_body: outfit.grip_body,
            home_facing: stance.facing,
            body: RefCell::default(),
            head_y: Cell::default(),
            act: Act::new(stance.facing, idle_phase(show)),
            standing: Standing::default(),
            motion: RefCell::default(),
            queued_moves: Rc::default(),
            trail: OnceCell::new(),
            hover: Cell::default(),
            show: show.clone(),
        });
        stage.set_name(node, &alloc::format!("player-{}", player.card.key));
        sprite.put_on_look();
        stage.set_depth(node, sprite.depth_now());
        sprite.change_status(Start::Kept);
        sprite
    }

    fn stage(&self) -> &Stage {
        self.show.stage()
    }

    #[must_use]
    pub const fn id(&self) -> PlayerId {
        self.id
    }

    #[must_use]
    pub const fn node(&self) -> Node {
        self.node
    }

    #[must_use]
    pub fn is_swinging(&self) -> bool {
        self.act.clip.get() == Clip::Block
    }

    #[must_use]
    pub fn position(&self) -> Point {
        self.stage().position(self.node)
    }

    pub fn set_position(&self, at: Point) {
        self.stage().set_position(self.node, at.x, at.y);
    }

    #[must_use]
    pub fn depth(&self) -> f64 {
        self.stage().depth(self.node)
    }

    #[must_use]
    pub fn is_active(&self) -> bool {
        self.stage().is_alive(self.node)
    }

    #[must_use]
    pub const fn head_offset(&self) -> f64 {
        self.head_y.get()
    }

    #[must_use]
    pub const fn facing(&self) -> Facing {
        self.act.facing.get()
    }

    pub fn set_facing(&self, facing: Facing) {
        self.act.facing.set(facing);
    }

    fn face(&self, from: Point, to: Point) {
        if let Some(facing) = facing_for_step(from, to) {
            self.set_facing(facing);
        }
    }

    pub fn set_hit_area(&self, area: HitArea) {
        self.stage().set_hit_area(self.node, area);
    }

    fn land(&self) {
        self.show.tell(&Event::PitchCue(PitchCue::Land));
    }

    fn player<T>(&self, look: impl FnOnce(&Player) -> T) -> Option<T> {
        self.show.seen().find(self.id).map(look)
    }

    fn is_down(&self) -> bool {
        let is_down = |player: &Player| player.is(Status::Prone) || player.is(Status::Stunned);
        self.player(is_down).unwrap_or(false)
    }

    fn is_on_pitch(&self) -> bool {
        self.player(player_box_of) == Some(PlayerBox::Pitch)
    }

    pub fn motion(&self) -> Drawing {
        crate::playback::when_finished(self.motion.borrow().clone())
    }

    pub fn move_next(&self, work: impl Future<Output = Moved> + 'static) {
        let before = self.motion();
        let motion = self.stage().spawn_for(self.node, async move {
            before.await;
            work.await
        });
        self.motion.replace(Some(motion));
    }

    #[must_use]
    pub fn queue_move(&self) -> QueuedMove {
        self.queued_moves.set(self.queued_moves.get() + 1);
        QueuedMove(Rc::clone(&self.queued_moves))
    }

    #[must_use]
    pub fn is_moving(&self) -> bool {
        self.queued_moves.get() > 0
    }

    pub fn set_raised(&self, is_raised: bool) {
        self.standing.is_raised.set(is_raised);
        self.stage().set_depth(self.node, self.depth_now());
    }

    fn set_flying(&self, is_flying: bool) {
        self.standing.is_flying.set(is_flying);
        self.stage().set_depth(self.node, self.depth_now());
    }

    fn depth_now(&self) -> f64 {
        let is_above = self.standing.is_raised.get() || self.standing.is_flying.get();
        let lifted = if is_above { RAISED_DEPTH } else { 0.0 };
        PLAYER_DEPTH + self.position().y + lifted
    }

    fn fps(&self, clip: Clip) -> f64 {
        if clip == Clip::Idle {
            return self.art.idle_fps;
        }
        base_fps(clip) * f64::from(self.art.count(clip)) / 8.0
    }

    fn play(&self, clip: Clip, start: Start) {
        let act = &self.act;
        if act.leaned_from.take().is_some() {
            act.held.set(None);
        }
        let is_fresh = start == Start::Fresh;
        if act.clip.get() == clip && !is_fresh {
            return;
        }
        act.lying.set(None);
        act.clip.set(clip);
        let now = act.clock.get();
        let falls = clip == Clip::Fall;
        let has_fallen = falls && !is_fresh;
        act.began
            .set(if has_fallen { now - LONG_AGO_MS } else { now });
        act.land_at.set(if falls && is_fresh {
            now + KNOCK_LAND_MS
        } else {
            f64::INFINITY
        });
    }

    fn beat(&self, clip: Clip) -> (u32, Motion) {
        let act = &self.act;
        let last = self.art.count(clip).saturating_sub(1);
        let elapsed = if clip == Clip::Idle {
            self.stage().now()
        } else {
            act.clock.get() - act.began.get()
        };
        let step = |elapsed: f64| index_of(elapsed / 1000.0 * self.fps(clip));
        if clip.is_one_shot() {
            let step = step(elapsed);
            let is_over = step >= last;
            return (step.min(last), motion_if(!is_over));
        }
        if clip == Clip::Idle && self.show.device().has_reduced_motion {
            return (0, Motion::Still);
        }
        (step(elapsed + act.phase) % (last + 1), Motion::Moving)
    }

    fn check_landing(&self) -> Motion {
        let act = &self.act;
        if act.clock.get() < act.land_at.get() {
            return motion_if(act.land_at.get().is_finite());
        }
        act.land_at.set(f64::INFINITY);
        if self.is_visible() && self.standing.dugout_pose.get().is_none() {
            self.land();
        }
        Motion::Still
    }

    fn is_trail_fading(&self) -> bool {
        let trail = self.trail.get();
        trail.is_some_and(|trail| trail.tick() == Motion::Moving)
    }

    pub fn tick(&self, delta: f64) -> Motion {
        let act = &self.act;
        act.clock.set(act.clock.get() + delta);
        let is_fading = self.is_trail_fading();
        let landing = motion_if(self.check_landing() == Motion::Moving || is_fading);
        if !self.is_visible() {
            return landing;
        }
        self.take_new_picture();
        let clip = act.clip.get();
        let (index, motion) = self.beat(clip);
        let own = Pose::new(clip, self.facing(), index);
        let pose = act.held.get().or_else(|| act.lying.get());
        let pose = pose.unwrap_or(own);
        self.show_pose(pose);
        if act.holds_next.take() {
            act.held.set(Some(pose));
        }
        self.stage().set_depth(self.node, self.depth_now());
        if self.has_picture() && !is_fading {
            motion
        } else {
            landing
        }
    }

    pub fn destroy(&self) {
        if let Some(trail) = self.trail.get() {
            trail.destroy();
        }
        self.stage().destroy(self.node);
    }
}

impl Act {
    const fn new(facing: Facing, phase: f64) -> Self {
        Self {
            clip: Cell::new(Clip::Idle),
            facing: Cell::new(facing),
            clock: Cell::new(0.0),
            began: Cell::new(0.0),
            land_at: Cell::new(f64::INFINITY),
            held: Cell::new(None),
            lying: Cell::new(None),
            shown: Cell::new(None),
            leaned_from: Cell::new(None),
            holds_next: Cell::new(false),
            phase,
        }
    }
}

#[cfg(test)]
mod tests;
