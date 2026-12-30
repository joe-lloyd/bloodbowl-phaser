use crate::{
    events::{Event, KickoffEventStepResolved},
    game::{Flow, Match},
    ids::TeamId,
    state::{
        kick::{Kick, KickoffChoice, KickoffEvent, KickoffTurn},
        questions::Pending,
        words::KickStage,
    },
};

#[must_use]
pub fn kickoff_turn_of(m: &Match) -> Option<&KickoffTurn> {
    m.kick.as_ref().and_then(Kick::turn)
}

#[must_use]
pub fn kickoff_choice_of(m: &Match) -> Option<&KickoffChoice> {
    m.kick.as_ref().and_then(Kick::choice)
}

pub(crate) fn close_with(m: &mut Match, resolved: KickoffEventStepResolved) -> Flow {
    if let Some(kick) = &mut m.kick {
        kick.step = None;
        kick.stage = if kick.stage == KickStage::Coach {
            KickStage::HighKick
        } else {
            KickStage::Scatter
        };
    }
    if matches!(m.pending, Some(Pending::KickoffEvent(_))) {
        m.pending = None;
    }
    m.emit(Event::KickoffEventStepResolved(resolved))
}

pub fn finish_turn(m: &mut Match, event: KickoffEvent, team: TeamId) -> Flow {
    close_with(
        m,
        KickoffEventStepResolved {
            event,
            team,
            skipped: false,
        },
    )
}
