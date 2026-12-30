use alloc::rc::Rc;
use core::cell::Cell;

use domain::{
    events::Event,
    state::words::{Phase, SubPhase},
};

use super::{
    blocks::BlockReplies, notices::tell_notices, opening::Opening, replies::listen_to_replies,
};
use crate::{
    show::{Company, Show, on},
    stage::ContactKind,
};

pub struct Phases {
    show: Show,
    opening: Rc<Opening>,
    entered: Cell<Option<Phase>>,
}

impl Phases {
    pub fn install(show: &Show) {
        let phases = Rc::new(Self {
            show: show.clone(),
            opening: Opening::new(show),
            entered: Cell::default(),
        });
        listen_to_replies(show);
        BlockReplies::install(show);
        tell_notices(show);
        let this = Rc::clone(&phases);
        on!(show, Phases, Event::PhaseChanged(changed) => {
            this.change(changed.phase, changed.sub_phase);
        });
        let this = Rc::clone(&phases);
        show.on_contact(move |contact| {
            if contact.kind == ContactKind::Down && contact.node.is_none() {
                this.skip();
            }
        });
        let now = show.seen();
        phases.change(now.phase, now.sub_phase);
    }

    fn change(&self, phase: Phase, sub_phase: Option<SubPhase>) {
        if self.entered.replace(Some(phase)) != Some(phase) {
            self.enter(phase, sub_phase);
        }
        let is_placing = matches!(
            sub_phase,
            Some(SubPhase::SetupKicking | SubPhase::SetupReceiving)
        );
        if phase == Phase::Setup && is_placing {
            self.opening.show_placement(sub_phase);
        }
    }

    fn enter(&self, phase: Phase, sub_phase: Option<SubPhase>) {
        match phase {
            Phase::Setup => self.opening.enter(sub_phase),
            Phase::Kickoff => {
                self.show.tell(&Event::HideSetupControls);
                if sub_phase == Some(SubPhase::RollKickoff) {
                    self.show
                        .tell(&Event::Notification("Select Kicker & Target".into()));
                }
            }
            Phase::Play => self.show.tell(&Event::HideSetupControls),
            Phase::SandboxIdle | Phase::Touchdown | Phase::Halftime | Phase::GameOver => {}
        }
    }

    fn skip(&self) {
        let is_between_drives =
            matches!(self.entered.get(), Some(Phase::Touchdown | Phase::Halftime));
        if is_between_drives && self.show.viewer().company != Company::Online {
            self.show.tell(&Event::SkipDriveSequence);
        }
    }
}
