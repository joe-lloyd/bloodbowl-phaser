use alloc::{rc::Rc, vec::Vec};
use core::cell::{Cell, RefCell};

use domain::{
    events::{Event, NetworkCommandRejected},
    rules::decision_owner::decision_owner,
    state::questions::{Pending, Question},
};

use crate::{
    show::{Show, on},
    tasks::{Moment, Task},
};

const THAW_AFTER_LANDING_MS: f64 = 450.0;
const STOP_MS: f64 = 400.0;
const SLOWEST: f64 = 0.001;

const PREVIEW: &str = "preview";
const CONFIRM: &str = "confirm";
const REROLL: &str = "reroll";
const BLOCK_DICE: &str = "block-dice";
const PUSH_DIRECTION: &str = "push-direction";
const FOLLOW_UP: &str = "follow-up";
const BLOCK_CHOICES: [&str; 4] = [PREVIEW, BLOCK_DICE, PUSH_DIRECTION, FOLLOW_UP];

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Dice {
    Flying,
    Landed,
}

pub struct Freeze {
    show: Show,
    choices: RefCell<Vec<&'static str>>,
    dice: Cell<Dice>,
    duration: Cell<f64>,
    stopping: RefCell<Option<(Task, Moment)>>,
    thaw: RefCell<Option<Task>>,
}

async fn slow_to_stop(show: Show, stopped: Moment, duration: f64) {
    let (clock, stage) = (show.playback().clock(), show.stage());
    let is_sudden = show.device().has_reduced_motion || stage.speed() < 1.0;
    let duration = if is_sudden { 0.0 } else { duration };
    let start = clock.now();
    while clock.now() - start < duration {
        let share = (clock.now() - start) / duration;
        stage.set_speed((1.0 - share).max(SLOWEST));
        clock.next_step().await;
    }
    stage.set_speed(0.0);
    stopped.fire();
}

impl Freeze {
    #[must_use]
    pub fn new(show: &Show) -> Rc<Self> {
        let freeze = Rc::new(Self {
            show: show.clone(),
            choices: RefCell::default(),
            dice: Cell::new(Dice::Landed),
            duration: Cell::new(STOP_MS),
            stopping: RefCell::default(),
            thaw: RefCell::default(),
        });
        freeze.listen_to_questions();
        freeze.listen_to_blocks();
        freeze
    }

    pub fn set_stop_duration(&self, ms: f64) {
        self.duration.set(ms);
    }

    fn listen_to_questions(self: &Rc<Self>) {
        let show = &self.show;
        let this = Rc::clone(self);
        on!(show, Freeze, Event::DiceInAir(tray) => {
            if tray.landed_through >= tray.thrown && !this.choices.borrow().is_empty() {
                this.stop();
            }
        });
        let this = Rc::clone(self);
        on!(show, Freeze, Event::DecisionRequested(question) => {
            if this.stops_for(question) {
                this.hold(question.word());
            }
        });
        let this = Rc::clone(self);
        on!(show, Freeze, Event::DecisionResolved(answer) => this.answered(&answer.kind));
        let this = Rc::clone(self);
        on!(show, Freeze, Event::RequestConfirmation(_) => this.hold(CONFIRM));
        let this = Rc::clone(self);
        on!(show, Freeze, Event::ConfirmationResult(_) => this.answered(CONFIRM));
    }

    fn stops_for(&self, question: &Question) -> bool {
        let owner = decision_owner(&self.show.seen(), &Pending::from(question.clone()));
        let is_ours = owner.is_none_or(|team| self.show.viewer().coaches(team));
        is_ours || BLOCK_CHOICES.contains(&question.word())
    }

    fn listen_to_blocks(self: &Rc<Self>) {
        let show = &self.show;
        let this = Rc::clone(self);
        on!(show, Freeze, Event::BlockDialog(_) => {
            if !this.choices.borrow().contains(&BLOCK_DICE) {
                this.hold(PREVIEW);
            }
        });
        let this = Rc::clone(self);
        on!(show, Freeze, Event::RollBlockDice(_) => this.answered(PREVIEW));
        let this = Rc::clone(self);
        on!(show, Freeze, Event::BlockDiceRolled(_) => {
            this.hold(BLOCK_DICE);
            this.answered(PREVIEW);
        });
        let this = Rc::clone(self);
        on!(show, Freeze, Event::SelectPushDirection(_) => this.hold(PUSH_DIRECTION));
        let this = Rc::clone(self);
        on!(show, Freeze, Event::FollowUpPrompt(_) => this.hold(FOLLOW_UP));
        let this = Rc::clone(self);
        on!(show, Freeze, Event::BlockRollCancelled | Event::TurnEnded(_) => this.clear_block());
        let this = Rc::clone(self);
        on!(show, Freeze, Event::NetworkCommandRejected(refusal) => this.block_refused(refusal));
    }

    fn block_refused(self: &Rc<Self>, refusal: &NetworkCommandRejected) {
        if matches!(refusal.command_type.as_str(), "block" | "multiple-block") {
            self.clear_block();
        }
    }

    fn clear_block(self: &Rc<Self>) {
        for choice in BLOCK_CHOICES {
            self.answered(choice);
        }
    }

    fn hold(self: &Rc<Self>, choice: &'static str) {
        let mut choices = self.choices.borrow_mut();
        if !choices.contains(&choice) {
            choices.push(choice);
        }
        drop(choices);
        if !self.show.playback().dice().in_air() || self.dice.get() == Dice::Flying {
            self.stop();
        }
    }

    fn answered(self: &Rc<Self>, choice: &str) {
        let mut choices = self.choices.borrow_mut();
        let was_open = choices.contains(&choice);
        choices.retain(|open| *open != choice);
        let is_still_asked = !choices.is_empty();
        drop(choices);
        if was_open && !is_still_asked && self.dice.get() == Dice::Landed {
            let delay = if choice == REROLL {
                THAW_AFTER_LANDING_MS
            } else {
                0.0
            };
            self.release(delay);
        }
    }

    #[must_use]
    pub fn dice_flight(self: &Rc<Self>, dice: Dice) -> Moment {
        self.dice.set(dice);
        if dice == Dice::Flying {
            return self.stop();
        }
        if self.choices.borrow().is_empty() || self.show.playback().dice().in_air() {
            self.release(THAW_AFTER_LANDING_MS);
        }
        let landed = Moment::new();
        landed.fire();
        landed
    }

    fn keep_frozen(&self) {
        if let Some(thaw) = self.thaw.take() {
            thaw.cancel();
        }
    }

    fn stop(self: &Rc<Self>) -> Moment {
        self.keep_frozen();
        if let Some((_, stopped)) = &*self.stopping.borrow() {
            return stopped.clone();
        }
        let stopped = Moment::new();
        let work = slow_to_stop(self.show.clone(), stopped.clone(), self.duration.get());
        let task = self.show.playback().spawn(work);
        self.stopping.replace(Some((task, stopped.clone())));
        stopped
    }

    fn release(self: &Rc<Self>, delay: f64) {
        self.keep_frozen();
        let this = Rc::clone(self);
        let work = async move {
            this.show.playback().clock().wait(delay).await;
            this.resume();
        };
        self.thaw.replace(Some(self.show.playback().spawn(work)));
    }

    fn resume(&self) {
        if let Some((task, _)) = self.stopping.take() {
            task.cancel();
            self.show.stage().set_speed(1.0);
        }
    }
}

#[cfg(test)]
mod tests {
    use domain::{
        events::{DiceInAir, Event},
        ids::TeamId,
        skill::Skill,
        state::questions::{Question, ReactionQuestion},
    };

    use super::{Dice, Freeze, REROLL};
    use crate::{
        rig::{Art2d, Rig},
        show::{Company, Viewer},
    };

    fn tray(landed_through: i32) -> Event {
        Event::DiceInAir(DiceInAir {
            count: 2 - landed_through,
            thrown: 2,
            landed_through,
        })
    }

    fn speed_while_asking(chooser: TeamId) -> f64 {
        let rig = Rig::new(&[(0, (8, 5)), (1, (7, 5))], Art2d::Whole);
        rig.show.set_viewer(Viewer {
            company: Company::Online,
            team: Some(TeamId::FIRST),
        });
        let _freeze = Freeze::new(&rig.show);
        let question = ReactionQuestion {
            chooser,
            ..ReactionQuestion::of(
                &rig.show.live().players[0],
                Skill::Bloodlust,
                "Move?".into(),
            )
        };
        let asked = Question::Reaction(question);
        rig.show.tell(&Event::DecisionRequested(asked));
        rig.show.step(500.0);
        rig.show.step(500.0);
        rig.show.stage().speed()
    }

    #[test]
    fn the_pitch_stops_for_our_own_question_and_lives_on_during_the_other_coachs() {
        assert_eq!(
            [TeamId::FIRST, TeamId::SECOND].map(speed_while_asking),
            [0.0, 1.0]
        );
    }

    #[test]
    fn a_choice_for_the_second_roll_leaves_room_to_move_between_rolls() {
        let rig = Rig::new(&[(0, (8, 5)), (1, (7, 5))], Art2d::Whole);
        let show = &rig.show;
        let freeze = Freeze::new(show);
        show.tell(&tray(0));
        freeze.hold(REROLL);
        for (landed, expected) in [(1, 1.0), (2, 0.0)] {
            let stopped = freeze.dice_flight(Dice::Flying);
            show.step(500.0);
            assert!(stopped.has_passed());
            assert_eq!(show.stage().speed(), 0.0);
            assert!(freeze.dice_flight(Dice::Landed).has_passed());
            show.tell(&tray(landed));
            show.step(500.0);
            assert!((show.stage().speed() - expected).abs() < f64::EPSILON);
        }
        freeze.answered(REROLL);
        show.step(500.0);
        assert!((show.stage().speed() - 1.0).abs() < f64::EPSILON);
    }
}
