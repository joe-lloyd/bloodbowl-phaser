use alloc::{boxed::Box, vec, vec::Vec};
use core::mem;

use super::{
    ease::Ease,
    nodes::{Node, Nodes, Prop},
    playing::Playing,
};

pub(super) type Call = Box<dyn FnOnce()>;
pub(super) type Update = Box<dyn FnMut(f64)>;

const SHORTEST: f64 = 0.01;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Repeat {
    Times(u32),
    Forever,
}

#[derive(Clone, Copy)]
struct Timing {
    duration: f64,
    delay: f64,
    hold: f64,
    ease: Ease,
    repeat: Repeat,
    is_yoyo: bool,
}

#[derive(Clone, Copy)]
struct Goal {
    prop: Prop,
    from: Option<f64>,
    to: f64,
}

#[derive(Default)]
struct Calls {
    start: Option<Call>,
    update: Option<Update>,
    complete: Option<Call>,
}

#[must_use]
pub struct Tween {
    targets: Vec<Node>,
    goals: Vec<Goal>,
    timing: Timing,
    calls: Calls,
    is_last_act: bool,
}

impl Tween {
    fn new(targets: Vec<Node>, goals: Vec<Goal>) -> Self {
        Self {
            targets,
            goals,
            timing: Timing {
                duration: 1000.0,
                delay: 0.0,
                hold: 0.0,
                ease: Ease::Linear,
                repeat: Repeat::Times(0),
                is_yoyo: false,
            },
            calls: Calls::default(),
            is_last_act: false,
        }
    }

    pub fn of(node: Node) -> Self {
        Self::new(vec![node], Vec::new())
    }

    pub fn of_all(nodes: &[Node]) -> Self {
        Self::new(nodes.to_vec(), Vec::new())
    }

    pub fn count(from: f64, to: f64) -> Self {
        let goal = Goal {
            prop: Prop::X,
            from: Some(from),
            to,
        };
        Self::new(Vec::new(), vec![goal])
    }

    fn goal(mut self, goal: Goal) -> Self {
        if goal.prop == Prop::Scale {
            let along = |prop: Prop| Goal { prop, ..goal };
            self.goals
                .extend([along(Prop::ScaleX), along(Prop::ScaleY)]);
        } else {
            self.goals.push(goal);
        }
        self
    }

    pub fn to(self, prop: Prop, to: f64) -> Self {
        self.goal(Goal {
            prop,
            from: None,
            to,
        })
    }

    pub fn from_to(self, prop: Prop, from: f64, to: f64) -> Self {
        self.goal(Goal {
            prop,
            from: Some(from),
            to,
        })
    }

    pub const fn duration(mut self, ms: f64) -> Self {
        self.timing.duration = ms.max(SHORTEST);
        self
    }

    pub const fn delay(mut self, ms: f64) -> Self {
        self.timing.delay = ms;
        self
    }

    pub const fn hold(mut self, ms: f64) -> Self {
        self.timing.hold = ms;
        self
    }

    pub const fn ease(mut self, ease: Ease) -> Self {
        self.timing.ease = ease;
        self
    }

    pub const fn yoyo(mut self) -> Self {
        self.timing.is_yoyo = true;
        self
    }

    pub const fn repeat(mut self, repeat: Repeat) -> Self {
        self.timing.repeat = repeat;
        self
    }

    pub fn on_start(mut self, call: impl FnOnce() + 'static) -> Self {
        self.calls.start = Some(Box::new(call));
        self
    }

    pub fn on_update(mut self, call: impl FnMut(f64) + 'static) -> Self {
        self.calls.update = Some(Box::new(call));
        self
    }

    pub fn on_complete(mut self, call: impl FnOnce() + 'static) -> Self {
        self.calls.complete = Some(Box::new(call));
        self
    }

    pub const fn then_destroy(mut self) -> Self {
        self.is_last_act = true;
        self
    }
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum Phase {
    Delayed,
    Ready,
    Forward,
    Backward,
    Holding,
    Over,
}

struct Track {
    node: Option<Node>,
    goal: Goal,
    phase: Phase,
    left: Repeat,
    elapsed: f64,
    start: f64,
    value: f64,
}

impl Track {
    const fn new(node: Option<Node>, goal: Goal, timing: &Timing) -> Self {
        Self {
            node,
            goal,
            phase: if timing.delay > 0.0 {
                Phase::Delayed
            } else {
                Phase::Ready
            },
            left: timing.repeat,
            elapsed: timing.delay,
            start: 0.0,
            value: 0.0,
        }
    }

    fn step(&mut self, timing: &Timing, delta: f64, nodes: &Nodes) -> Moved {
        let delta = self.count_down(timing, delta);
        match self.phase {
            Phase::Ready => {
                let shown = self
                    .node
                    .map_or(0.0, |node| nodes.value(node, self.goal.prop));
                self.start = self.goal.from.unwrap_or(shown);
                self.value = self.start;
                self.elapsed = 0.0;
                self.phase = Phase::Forward;
                Moved::Placed
            }
            Phase::Forward | Phase::Backward => {
                self.glide(timing, delta);
                Moved::Played
            }
            Phase::Delayed | Phase::Holding | Phase::Over => Moved::Still,
        }
    }

    fn count_down(&mut self, timing: &Timing, delta: f64) -> f64 {
        if !matches!(self.phase, Phase::Delayed | Phase::Holding) {
            return delta;
        }
        self.elapsed -= delta;
        if self.elapsed > 0.0 {
            return delta;
        }
        if self.phase == Phase::Delayed {
            self.phase = Phase::Ready;
        } else {
            self.turn_back(timing, 0.0);
        }
        0.0
    }

    fn glide(&mut self, timing: &Timing, delta: f64) {
        let is_forward = self.phase == Phase::Forward;
        let elapsed = self.elapsed + delta;
        self.elapsed = elapsed.clamp(0.0, timing.duration);
        let share = self.elapsed / timing.duration;
        let way = if is_forward { share } else { 1.0 - share };
        self.value = if way < 1.0 {
            self.start + (self.goal.to - self.start) * timing.ease.at(way)
        } else {
            self.goal.to
        };
        if elapsed < timing.duration {
            return;
        }
        let rest = elapsed - timing.duration;
        if !is_forward {
            self.again(rest);
        } else if timing.hold > 0.0 {
            self.elapsed = timing.hold;
            self.phase = Phase::Holding;
        } else {
            self.turn_back(timing, rest);
        }
    }

    const fn turn_back(&mut self, timing: &Timing, rest: f64) {
        if timing.is_yoyo {
            self.elapsed = rest;
            self.phase = Phase::Backward;
        } else {
            self.again(rest);
        }
    }

    const fn again(&mut self, rest: f64) {
        self.elapsed = rest;
        self.phase = Phase::Forward;
        match self.left {
            Repeat::Forever => {}
            Repeat::Times(0) => self.phase = Phase::Over,
            Repeat::Times(left) => self.left = Repeat::Times(left - 1),
        }
    }
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum Moved {
    Still,
    Placed,
    Played,
}

struct Act {
    tracks: Vec<Track>,
    timing: Timing,
    wait: f64,
    has_started: bool,
    calls: Calls,
    doomed: Vec<Node>,
}

impl Act {
    fn new(tween: Tween) -> Self {
        let Tween {
            targets,
            goals,
            timing,
            calls,
            is_last_act,
        } = tween;
        let tracks = goals.iter().flat_map(|goal| {
            let nodes = targets.iter().copied().map(Some);
            let counter = targets.is_empty().then_some(None);
            nodes
                .chain(counter)
                .map(|node| Track::new(node, *goal, &timing))
        });
        Self {
            tracks: tracks.collect(),
            timing,
            wait: timing.delay,
            has_started: false,
            calls,
            doomed: if is_last_act { targets } else { Vec::new() },
        }
    }

    fn has_target(&self, node: Node) -> bool {
        self.tracks.iter().any(|track| track.node == Some(node))
    }

    fn is_pointless(&self, nodes: &Nodes) -> bool {
        self.timing.repeat == Repeat::Forever
            && self
                .tracks
                .iter()
                .all(|track| track.node.is_some_and(|node| nodes.get(node).is_none()))
    }
}

pub(super) struct Play {
    acts: Vec<Act>,
    current: usize,
    has_begun: bool,
    playing: Playing,
}

pub(super) enum Entrance {
    Nobody,
    Finished,
    Ready(f64, Option<Call>),
}

#[derive(Default)]
pub(super) struct News {
    pub(super) update: Option<(Update, f64)>,
    pub(super) is_over: bool,
}

#[derive(Default)]
pub(super) struct Ending {
    pub(super) complete: Option<Call>,
    pub(super) doomed: Vec<Node>,
    pub(super) playing: Option<Playing>,
}

#[derive(Default)]
pub(super) struct Timeline(Vec<Play>);

impl Timeline {
    pub(super) fn play(&mut self, tweens: Vec<Tween>) -> Playing {
        let playing = Playing::default();
        let acts: Vec<Act> = tweens.into_iter().map(Act::new).collect();
        if acts.is_empty() {
            playing.finish();
        }
        self.0.push(Play {
            has_begun: acts.len() == 1,
            acts,
            current: 0,
            playing: playing.clone(),
        });
        playing
    }

    pub(super) const fn is_resting(&self) -> bool {
        self.0.is_empty()
    }

    pub(super) fn kill(&self, node: Node) {
        for play in &self.0 {
            if play.acts.iter().any(|act| act.has_target(node)) {
                play.playing.stop();
            }
        }
    }

    pub(super) fn stop_all(&self) {
        for play in &self.0 {
            play.playing.stop();
        }
    }

    pub(super) fn take_ended(&mut self) -> Vec<Play> {
        self.0
            .extract_if(.., |play| !play.playing.is_running())
            .collect()
    }

    pub(super) fn enter(&mut self, index: usize, delta: f64) -> Entrance {
        let Some(play) = self.0.get_mut(index) else {
            return Entrance::Nobody;
        };
        let delta = if mem::replace(&mut play.has_begun, true) {
            delta
        } else {
            0.0
        };
        let is_running = play.playing.is_running();
        let Some(act) = play.acts.get_mut(play.current).filter(|_| is_running) else {
            return Entrance::Finished;
        };
        if act.has_started {
            return Entrance::Ready(delta, None);
        }
        act.wait -= delta;
        if act.wait > 0.0 {
            return Entrance::Ready(delta, None);
        }
        act.has_started = true;
        Entrance::Ready(0.0, act.calls.start.take())
    }

    pub(super) fn advance(&mut self, at: (usize, f64), nodes: &mut Nodes) -> News {
        let (index, delta) = at;
        let Some(play) = self
            .0
            .get_mut(index)
            .filter(|play| play.playing.is_running())
        else {
            return News::default();
        };
        let Some(act) = play.acts.get_mut(play.current) else {
            return News::default();
        };
        if act.is_pointless(nodes) {
            play.playing.stop();
            return News::default();
        }
        let mut played = None;
        for track in &mut act.tracks {
            let moved = track.step(&act.timing, delta, nodes);
            if let Some(node) = track.node.filter(|_| moved != Moved::Still) {
                nodes.put(node, (track.goal.prop, track.value));
            }
            if moved == Moved::Played {
                played = played.or(Some(track.value));
            }
        }
        News {
            update: played.and_then(|value| Some((act.calls.update.take()?, value))),
            is_over: act.tracks.iter().all(|track| track.phase == Phase::Over),
        }
    }

    pub(super) fn give_back(&mut self, index: usize, update: Update) {
        let play = self.0.get_mut(index);
        if let Some(act) = play.and_then(|play| play.acts.get_mut(play.current)) {
            act.calls.update = Some(update);
        }
    }

    pub(super) fn finish(&mut self, index: usize) -> Ending {
        let Some(play) = self
            .0
            .get_mut(index)
            .filter(|play| play.playing.is_running())
        else {
            return Ending::default();
        };
        let Some(act) = play.acts.get_mut(play.current) else {
            return Ending::default();
        };
        play.current += 1;
        Ending {
            complete: act.calls.complete.take(),
            doomed: mem::take(&mut act.doomed),
            playing: (play.current >= play.acts.len()).then(|| play.playing.clone()),
        }
    }
}
