use alloc::{
    collections::VecDeque,
    format,
    rc::{Rc, Weak},
    string::String,
};
use core::cell::{Cell, RefCell};

use domain::events::{Announce, AnnouncementKind, Event, MatchMoment, UiTurnover};

use super::{audience::Audience, clock::Clock, dice::DiceWatch};
use crate::tasks::{Moment, Task, Tasks};

const RESULT_BEAT_MS: f64 = 600.0;
const TURNOVER_BEAT_MS: f64 = 300.0;
const KICKOFF_QUIET_MS: f64 = 500.0;
const KICKOFF_LOOK_MS: f64 = 100.0;
const HELD_LOOK_MS: f64 = 100.0;

struct Card {
    moment: MatchMoment,
    duration: f64,
    ready: Option<Task>,
}

pub(super) struct Stagehands {
    pub(super) audience: Weak<dyn Audience>,
    pub(super) clock: Rc<Clock>,
    pub(super) dice: Rc<DiceWatch>,
    pub(super) tasks: Tasks,
}

pub(super) struct MomentQueue {
    hands: Stagehands,
    pending: RefCell<VecDeque<Card>>,
    idle: RefCell<Moment>,
    is_running: Cell<bool>,
    is_showing: Cell<bool>,
    does_wait_for_kickoff: Cell<bool>,
    is_after_kickoff: Cell<bool>,
    is_decision_open: Cell<bool>,
    is_touchback_open: Cell<bool>,
}

const fn duration_of(kind: AnnouncementKind) -> f64 {
    match kind {
        AnnouncementKind::Touchdown => 3100.0,
        AnnouncementKind::KickoffResult => 4600.0,
        AnnouncementKind::Casualty
        | AnnouncementKind::TimeUp
        | AnnouncementKind::TeamIntro
        | AnnouncementKind::Weather
        | AnnouncementKind::TurnStarted
        | AnnouncementKind::Halftime
        | AnnouncementKind::FullTime
        | AnnouncementKind::NextKicker => 2300.0,
    }
}

fn turnover_card(turnover: &UiTurnover) -> MatchMoment {
    let UiTurnover {
        reason,
        player_name,
        ..
    } = turnover;
    let reason = player_name
        .as_ref()
        .map_or_else(|| reason.clone(), |name| format!("{name}: {reason}"));
    MatchMoment {
        kind: "turnover".into(),
        headline: None,
        subtitle: None,
        reason: Some(reason),
    }
}

fn announced_card(announce: &Announce) -> MatchMoment {
    MatchMoment {
        kind: String::from(announce.kind.word()),
        headline: Some(announce.headline.clone()),
        subtitle: announce.subtitle.clone(),
        reason: None,
    }
}

impl MomentQueue {
    pub(super) fn new(hands: Stagehands) -> Rc<Self> {
        Rc::new(Self {
            hands,
            pending: RefCell::default(),
            idle: RefCell::default(),
            is_running: Cell::default(),
            is_showing: Cell::default(),
            does_wait_for_kickoff: Cell::default(),
            is_after_kickoff: Cell::default(),
            is_decision_open: Cell::default(),
            is_touchback_open: Cell::default(),
        })
    }

    pub(super) fn follow(&self, event: &Event) {
        if matches!(event, Event::KickoffSequenceCompleted(_)) {
            self.is_after_kickoff.set(true);
        }
        if matches!(event, Event::DecisionRequested(_)) {
            self.is_decision_open.set(true);
        }
        if matches!(event, Event::DecisionResolved(_)) {
            self.is_decision_open.set(false);
        }
        if matches!(event, Event::TouchbackAwarded(_)) {
            self.is_touchback_open.set(true);
        }
        if matches!(event, Event::BallPlaced(_)) {
            self.is_touchback_open.set(false);
        }
    }

    pub(super) fn announce(self: &Rc<Self>, event: &Event) {
        if let Event::UiTurnover(turnover) = event {
            let ready = self.after_the_dice(TURNOVER_BEAT_MS);
            self.enqueue(Card {
                moment: turnover_card(turnover),
                duration: 1500.0,
                ready,
            });
        }
        if let Event::Announce(announce) = event {
            let is_turn = announce.kind == AnnouncementKind::TurnStarted;
            let ready = if is_turn && self.is_after_kickoff.replace(false) {
                let queue = Rc::clone(self);
                let work = async move { queue.kickoff_settled().await };
                Some(self.hands.tasks.spawn(work))
            } else {
                self.after_the_dice(RESULT_BEAT_MS)
            };
            self.enqueue(Card {
                moment: announced_card(announce),
                duration: duration_of(announce.kind),
                ready,
            });
        }
    }

    fn after_the_dice(&self, beat: f64) -> Option<Task> {
        let Stagehands {
            clock, dice, tasks, ..
        } = &self.hands;
        if !dice.in_air() {
            return None;
        }
        let (clock, dice) = (Rc::clone(clock), Rc::clone(dice));
        Some(tasks.spawn(async move {
            dice.landed().await;
            clock.wait(beat).await;
        }))
    }

    async fn kickoff_settled(&self) {
        let Stagehands { clock, dice, .. } = &self.hands;
        self.does_wait_for_kickoff.set(true);
        let mut quiet_since = clock.now();
        while clock.now() - quiet_since < KICKOFF_QUIET_MS {
            clock.wait(KICKOFF_LOOK_MS).await;
            if dice.in_air() || self.is_decision_open.get() || self.is_touchback_open.get() {
                dice.landed().await;
                quiet_since = clock.now();
            }
        }
        self.does_wait_for_kickoff.set(false);
    }

    fn enqueue(self: &Rc<Self>, card: Card) {
        self.pending.borrow_mut().push_back(card);
        if !self.is_running.replace(true) {
            let queue = Rc::clone(self);
            self.hands.tasks.spawn(async move { queue.play().await });
        }
    }

    fn next(&self) -> Option<Card> {
        self.pending.borrow_mut().pop_front()
    }

    async fn play(&self) {
        while let Some(card) = self.next() {
            if let Some(ready) = card.ready {
                ready.await;
            }
            self.is_showing.set(true);
            self.present(Some(card.moment));
            self.hands.clock.wait(card.duration).await;
            self.is_showing.set(false);
            self.present(None);
        }
        self.is_running.set(false);
        self.idle.take().fire();
    }

    fn present(&self, moment: Option<MatchMoment>) {
        if let Some(audience) = self.hands.audience.upgrade() {
            audience.hear(&Event::PresentMoment(moment));
        }
    }

    pub(super) const fn is_busy(&self) -> bool {
        self.is_running.get()
    }

    pub(super) fn has_moments_to_show(&self) -> bool {
        let is_held = self.does_wait_for_kickoff.get()
            && !self.is_showing.get()
            && (self.is_decision_open.get() || self.is_touchback_open.get());
        self.is_busy() && !is_held
    }

    pub(super) async fn when_idle(&self) {
        while self.is_busy() {
            let idle = self.idle.borrow().clone();
            idle.await;
        }
    }

    pub(super) async fn when_shown(&self) {
        while self.has_moments_to_show() {
            self.hands.clock.wait(HELD_LOOK_MS).await;
        }
    }
}
