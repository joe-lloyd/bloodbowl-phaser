use crate::{
    deathbowl::points::bind_points,
    events::Event,
    game::{Flow, Halt, Match},
    inducements::{match_inducements::revoke_match_grants, souvenirs::break_souvenirs},
    progression::match_stats::count_event,
    service::{
        drive_lifecycle::reset_activation_marks,
        match_flow::full_time,
        potion_wiring::bind_potion_hooks,
        turn_hooks::{end_kickoff_turn_on_fall, on_player_downed, sweep_chomped},
    },
    state::words::{Phase, Status},
    table::Table,
};

fn heard(m: &mut Match, outcome: Flow) -> Flow {
    let Err(Halt::Fault(message)) = outcome else {
        return outcome;
    };
    m.faults.push(message);
    Ok(())
}

fn change_phase(m: &mut Match, phase: Phase) -> Flow {
    if phase == Phase::Halftime {
        break_souvenirs(m)?;
    }
    if phase != Phase::GameOver {
        return Ok(());
    }
    m.bribes = Some(Table::default());
    revoke_match_grants(m)?;
    full_time(m)
}

fn bind_part_events(m: &mut Match, event: &Event) -> Flow {
    if let Event::PlayerKnockedDown(fallen) = event {
        end_kickoff_turn_on_fall(m, fallen.player)?;
        return on_player_downed(m, fallen.player);
    }
    if let Event::PlayerStatusChanged(seen) = event {
        if !seen.is(Status::Active) {
            on_player_downed(m, seen.id)?;
        }
        return sweep_chomped(m);
    }
    if matches!(event, Event::PlayerMoved(_)) {
        return sweep_chomped(m);
    }
    if let Event::PhaseChanged(changed) = event {
        return change_phase(m, changed.phase);
    }
    if matches!(
        event,
        Event::TurnStarted(_) | Event::KickoffTurnStarted(_) | Event::KickoffTurnEnded(_)
    ) {
        reset_activation_marks(m);
    }
    Ok(())
}

pub fn observe(m: &mut Match, event: &Event) -> Flow {
    count_event(m, event);
    if matches!(event, Event::BallThrownIn(_)) {
        m.notes.throw_ins = m.notes.throw_ins.wrapping_add(1);
    }
    let outcome = bind_part_events(m, event);
    heard(m, outcome)?;
    if m.format.rules.format.is_scored_in_points {
        let outcome = bind_points(m, event);
        heard(m, outcome)?;
    }
    let outcome = bind_potion_hooks(m, event);
    heard(m, outcome)
}
