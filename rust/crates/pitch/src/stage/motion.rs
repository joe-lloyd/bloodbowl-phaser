use alloc::{boxed::Box, vec, vec::Vec};

use super::{
    handle::Stage,
    nodes::Node,
    playing::Playing,
    timers::{Bell, Chime},
    tween::{Entrance, Tween},
};
use crate::tasks::{Moment, Outcome, Task};

const LONGEST_PAUSE_MS: f64 = 500.0;
const STEP_AFTER_A_PAUSE_MS: f64 = 33.0;

impl Stage {
    #[expect(clippy::must_use_candidate, reason = "Most tweens run on their own")]
    pub fn tween(&self, tween: Tween) -> Playing {
        self.chain(vec![tween])
    }

    #[expect(clippy::must_use_candidate, reason = "Most tweens run on their own")]
    pub fn chain(&self, tweens: Vec<Tween>) -> Playing {
        self.change(|world| world.timeline.play(tweens))
    }

    pub fn kill_tweens_of(&self, node: Node) {
        self.change(|world| world.timeline.kill(node));
    }

    #[must_use]
    pub fn wait(&self, ms: f64) -> Moment {
        let moment = Moment::new();
        self.ring(ms, Bell::Moment(moment.clone()));
        moment
    }

    pub fn after(&self, ms: f64, call: impl FnOnce() + 'static) -> Playing {
        self.ring(ms, Bell::Once(Box::new(call)))
    }

    pub fn every(&self, ms: f64, call: impl FnMut() + 'static) -> Playing {
        self.ring(ms, Bell::Every(Box::new(call)))
    }

    fn ring(&self, ms: f64, bell: Bell) -> Playing {
        self.change(|world| world.timers.add(ms, bell))
    }

    #[must_use]
    pub fn next_step(&self) -> Moment {
        self.read(|world| world.timers.next_step())
    }

    pub fn spawn(&self, work: impl Future<Output: Outcome> + 'static) -> Task {
        self.tasks.spawn(work)
    }

    pub fn spawn_for(&self, node: Node, work: impl Future<Output: Outcome> + 'static) -> Task {
        let task = self.tasks.spawn(work);
        let is_kept = self.change(|world| {
            let Some(body) = world.nodes.edit(node) else {
                return false;
            };
            body.tasks.retain(|task| !task.has_ended());
            body.tasks.push(task.clone());
            true
        });
        if !is_kept {
            task.cancel();
        }
        task
    }

    #[must_use]
    pub fn now(&self) -> f64 {
        self.read(|world| world.now)
    }

    #[must_use]
    pub fn speed(&self) -> f64 {
        self.read(|world| world.speed)
    }

    pub fn set_speed(&self, speed: f64) {
        self.change(|world| world.speed = speed.max(0.0));
    }

    pub fn step(&self, delta_ms: f64) {
        let delta = if delta_ms > LONGEST_PAUSE_MS {
            STEP_AFTER_A_PAUSE_MS
        } else {
            delta_ms.max(0.0)
        };
        let (scaled, next_step) = self.change(|world| {
            let scaled = delta * world.speed;
            world.cameras.step(delta, world.speed);
            world.now += scaled;
            world.timers.admit();
            (scaled, world.timers.take_next_step())
        });
        if scaled > 0.0 {
            self.step_timers(scaled);
            self.step_tweens(scaled);
        }
        self.drop_ended();
        next_step.fire();
        self.tasks.run();
    }

    fn step_timers(&self, delta: f64) {
        let mut index = 0;
        loop {
            match self.change(|world| world.timers.ring(index, delta)) {
                Chime::Nobody => return,
                Chime::Quiet => {}
                Chime::Once(bell, playing) => {
                    ring_once(bell);
                    playing.finish();
                }
                Chime::Every(mut ring, count, playing) => {
                    for _ in (0..count).take_while(|_| playing.is_running()) {
                        ring();
                    }
                    self.change(|world| world.timers.give_back(index, ring));
                }
            }
            index += 1;
        }
    }

    fn step_tweens(&self, delta: f64) {
        let mut index = 0;
        loop {
            match self.change(|world| world.timeline.enter(index, delta)) {
                Entrance::Nobody => return,
                Entrance::Finished => {}
                Entrance::Ready(delta, start) => {
                    if let Some(start) = start {
                        start();
                    }
                    self.step_tween(index, delta);
                }
            }
            index += 1;
        }
    }

    fn step_tween(&self, index: usize, delta: f64) {
        let news = self.change(|world| world.timeline.advance((index, delta), &mut world.nodes));
        if let Some((mut update, value)) = news.update {
            update(value);
            self.change(|world| world.timeline.give_back(index, update));
        }
        if !news.is_over {
            return;
        }
        let ending = self.change(|world| world.timeline.finish(index));
        if let Some(complete) = ending.complete {
            complete();
        }
        for node in ending.doomed {
            self.destroy(node);
        }
        if let Some(playing) = ending.playing {
            playing.finish();
        }
    }

    fn drop_ended(&self) {
        let ended = self.change(|world| (world.timeline.take_ended(), world.timers.take_ended()));
        drop(ended);
    }

    pub fn clear(&self) {
        self.tasks.clear();
        self.change(|world| {
            world.timeline.stop_all();
            world.timers.stop_all();
        });
        self.drop_ended();
        let nodes = [self.world(), self.screen()].map(|root| self.children(root));
        for node in nodes.into_iter().flatten() {
            self.destroy(node);
        }
    }
}

fn ring_once(bell: Bell) {
    match bell {
        Bell::Silent | Bell::Every(_) => {}
        Bell::Moment(moment) => moment.fire(),
        Bell::Once(call) => call(),
    }
}
