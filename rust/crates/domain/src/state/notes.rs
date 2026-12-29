use alloc::{string::String, vec::Vec};

use crate::{ids::TeamId, state::inducements::Offer};

#[derive(Clone, Debug, Default, PartialEq)]
pub struct Notes {
    pub inducement_session: Option<Offer>,
    pub turn_serial: u32,
    pub throw_ins: u32,
    pub is_handover_pending: bool,
    pub is_between_turns: bool,
    pub last_setup_error: Option<String>,
    pub reported_no_available_players: Vec<TeamId>,
}
