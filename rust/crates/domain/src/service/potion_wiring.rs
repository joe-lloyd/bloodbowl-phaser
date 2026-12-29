use crate::{
    events::Event,
    game::{Flow, Match},
    inducements::potion_hooks::{fungus_beer_collapse, orca_cola_break},
    state::words::Phase,
};

pub fn bind_potion_hooks(m: &mut Match, event: &Event) -> Flow {
    if let Event::PlayerActivated(player) = event
        && m.phase == Phase::Play
    {
        orca_cola_break(m, *player)?;
    }
    if matches!(event, Event::TurnStarted(_)) {
        let everyone = m.everyone_ids();
        fungus_beer_collapse(m, &everyone)?;
    }
    Ok(())
}
