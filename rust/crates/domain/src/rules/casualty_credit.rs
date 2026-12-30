use crate::{events::CasualtyCause, skill::Skill, state::player::Player};

#[must_use]
pub fn earns_casualty_spp(causer: Option<&Player>, victim: &Player, cause: CasualtyCause) -> bool {
    let Some(causer) = causer.filter(|causer| causer.id != victim.id) else {
        return false;
    };
    match cause {
        CasualtyCause::Block => true,
        CasualtyCause::Special => causer.team != victim.team && causer.has(Skill::ViolentInnovator),
        CasualtyCause::Foul
        | CasualtyCause::Dodge
        | CasualtyCause::Crowd
        | CasualtyCause::LethalFlight
        | CasualtyCause::LashOut => false,
    }
}
