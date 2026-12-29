use crate::{
    events::Event,
    game::{Flow, Match},
    inducements::potion_hooks::{fungus_beer_collapse, orca_cola_break},
    operations::in_order_operation::leave_queued,
    state::words::Phase,
};

pub fn bind_potion_hooks(m: &mut Match, event: &Event) -> Flow {
    if let Event::PlayerActivated(player) = event
        && m.phase == Phase::Play
    {
        leave_queued(m, |m| orca_cola_break(m, *player).map(|_| ()))?;
    }
    if matches!(event, Event::TurnStarted(_)) {
        let everyone = m.everyone_ids();
        leave_queued(m, |m| fungus_beer_collapse(m, &everyone).map(|_| ()))?;
    }
    Ok(())
}
