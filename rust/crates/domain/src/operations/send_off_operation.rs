use alloc::format;

use crate::{
    events::{Event, RefereeCause, RefereeVerdict},
    game::{Flow, Match},
    ids::PlayerId,
    operations::referee_call::resolve_send_off,
};

const SEEN_FOULING: &str = "Seen Fouling";

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct SendOff {
    pub player: PlayerId,
    pub reason: &'static str,
}

pub fn send_off(m: &mut Match, op: SendOff) -> Flow {
    let text = format!(
        "REFEREE SPOTTED IT! {} is being sent off!",
        m.player(op.player)?.name()
    );
    m.emit(Event::Notification(text))?;
    match resolve_send_off(m, op.player, RefereeCause::Foul)? {
        RefereeVerdict::Bribed => Ok(()),
        RefereeVerdict::Swayed => m.trigger_turnover(SEEN_FOULING),
        RefereeVerdict::SentOff => m.trigger_turnover(op.reason),
    }
}
