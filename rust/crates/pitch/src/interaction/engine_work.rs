use alloc::{rc::Rc, string::String};

use domain::{
    commands::Command,
    ids::PlayerId,
    service::activation::has_player_acted,
    state::{questions::Pending, words::Action},
};

use super::controller::Interaction;
use crate::show::Outcome;

const FAILED: &str = "command-failed: ";

pub(super) fn spoken(reason: &str) -> String {
    reason.strip_prefix(FAILED).unwrap_or(reason).into()
}

impl Interaction {
    fn is_asked(&self) -> bool {
        let game = self.show.live();
        game.pending.as_ref().is_some_and(Pending::asks_first)
    }

    pub(super) async fn next_news(&self) {
        let news = self.news.borrow().clone();
        news.await;
    }

    pub(super) async fn flow_idle(&self) {
        self.show.playback().caught_up().await;
        while self.is_asked() {
            self.next_news().await;
            self.show.playback().caught_up().await;
        }
    }

    async fn answered(&self, refusals: u32) -> Result<(), String> {
        let before = self.show.live();
        while Rc::ptr_eq(&before, &self.show.live()) {
            if self.refusals.get() != refusals {
                return Err("The host refused it".into());
            }
            self.show.playback().clock().next_step().await;
        }
        Ok(())
    }

    pub(super) async fn run(&self, command: &Command) -> Result<(), String> {
        let refusals = self.refusals.get();
        match self.show.command(command) {
            Outcome::Refused(reason) => return Err(spoken(&reason)),
            Outcome::Later => self.answered(refusals).await?,
            Outcome::Done => {}
        }
        if self.is_local() {
            self.flow_idle().await;
        } else {
            self.show.playback().caught_up().await;
        }
        Ok(())
    }

    pub(super) async fn dice_landed(&self) {
        let dice = self.show.playback().dice();
        dice.landed().await;
    }

    pub(super) async fn settle_activation_roll(&self, player: PlayerId, action: Action) -> bool {
        self.is_busy.set(true);
        self.flow_idle().await;
        self.dice_landed().await;
        self.is_busy.set(false);
        let game = self.show.live();
        let is_acting = game.active_as(player).is_some_and(|active| {
            active.action == Some(action) && active.forced_block != Some(true)
        });
        is_acting && !has_player_acted(&game, player)
    }
}
