use alloc::rc::Rc;

use domain::{
    events::{ActionMustBeRedeclared, Event, RazzleDazzleSecondAction, StepId},
    state::words::Phase,
};

use super::controller::Interaction;
use crate::show::{Rank, on};

impl Interaction {
    fn once_caught_up<T: Clone + 'static>(
        self: &Rc<Self>,
        data: &T,
        act: impl FnOnce(&Rc<Self>, T) + 'static,
    ) {
        let (this, data) = (Rc::clone(self), data.clone());
        self.spawn(async move {
            this.show.playback().caught_up().await;
            act(&this, data);
        });
    }

    pub(super) fn listen(self: &Rc<Self>) {
        let this = Rc::clone(self);
        self.show
            .listen(Rank::Gameplay, move |_| this.news.take().fire());
        self.listen_to_pushes();
        self.listen_to_targets();
        self.listen_to_choices();
        self.listen_to_the_plan();
        self.listen_to_the_engine();
        self.listen_to_the_match();
        self.listen_to_kickoff();
    }

    fn listen_to_choices(self: &Rc<Self>) {
        let show = &self.show;
        let this = Rc::clone(self);
        on!(show, Gameplay, Event::ActionSelected(chosen) => {
            this.once_caught_up(chosen, |this, chosen| {
                this.spawn(Rc::clone(this).select_action(chosen));
            });
        });
        let this = Rc::clone(self);
        on!(show, Gameplay, Event::StepSelected(selected) => {
            this.once_caught_up(&StepId::from_word(&selected.step), |this, step| {
                if let Some(step) = step {
                    this.select_step(step);
                }
            });
        });
        let this = Rc::clone(self);
        on!(show, Gameplay, Event::CancelAction => {
            this.once_caught_up(&(), |this, ()| this.cancel_action());
        });
        let this = Rc::clone(self);
        on!(show, Gameplay, Event::EndActivation => {
            this.once_caught_up(&(), |this, ()| this.end_activation());
        });
    }

    fn listen_to_the_plan(self: &Rc<Self>) {
        let show = &self.show;
        let this = Rc::clone(self);
        on!(show, Gameplay, Event::GoMovePlan => {
            this.once_caught_up(&(), |this, ()| this.start_plan());
        });
        let this = Rc::clone(self);
        on!(show, Gameplay, Event::ClearMovePlan => {
            this.once_caught_up(&(), |this, ()| this.clear_plan());
        });
        let this = Rc::clone(self);
        on!(show, Gameplay, Event::PickFinish(picked) => {
            this.once_caught_up(&picked.pick, |this, pick| this.pick_finish(pick));
        });
    }

    fn listen_to_the_engine(self: &Rc<Self>) {
        let show = &self.show;
        let this = Rc::clone(self);
        on!(show, Gameplay, Event::ResumeBlitzMove(resumed) => {
            this.resume_blitz_move(resumed.player);
        });
        let this = Rc::clone(self);
        on!(show, Gameplay, Event::ResumeBallAndChain(resumed) => {
            this.resume_ball_and_chain(resumed.player);
        });
        let this = Rc::clone(self);
        on!(
            show,
            Gameplay,
            Event::RazzleDazzleSecondAction(RazzleDazzleSecondAction { player })
                | Event::ActionMustBeRedeclared(ActionMustBeRedeclared { player }) => {
                this.spawn(Rc::clone(&this).await_declaration(*player));
            }
        );
        let this = Rc::clone(self);
        on!(show, Gameplay, Event::NetworkCommandRejected(refusal) => {
            this.reconcile_rejected_command(refusal);
        });
    }

    fn listen_to_the_match(self: &Rc<Self>) {
        let show = &self.show;
        let this = Rc::clone(self);
        on!(show, Gameplay, Event::GameStateRestored(_) => this.resume_active_player());
        let this = Rc::clone(self);
        on!(show, Gameplay, Event::PhaseChanged(changed) => {
            if changed.phase != Phase::Play {
                this.reset_after_play();
            }
        });
        let this = Rc::clone(self);
        on!(
            show,
            Gameplay,
            Event::KickoffTurnStarted(_) | Event::KickoffTurnEnded(_) => this.deselect_player()
        );
        let this = Rc::clone(self);
        on!(show, Markers, Event::TurnStarted(_) => this.deselect_player());
    }
}
