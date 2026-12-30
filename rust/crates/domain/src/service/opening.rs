use crate::{
    game::{Flow, Match},
    service::inducements::restore_match_inducements,
    skills::reroll_arbiter::begin_half,
    state::{questions::Pending, words::Phase},
};

fn restore_turn_manager(m: &mut Match) {
    m.turns.counts = m
        .team_ids()
        .map(|team| (team, m.turns.counts.count(team)))
        .collect();
    m.turns.stunned_at_start.get_or_insert_default();
    m.turns.rotation = m.turns.rotation.filter(|&rotation| rotation != 1);
}

pub fn open(m: &mut Match) -> Flow {
    restore_turn_manager(m);
    if m.phase == Phase::Play {
        begin_half(m)?;
    }
    restore_match_inducements(m)?;
    let asked = m
        .inducements
        .as_ref()
        .and_then(|held| held.pending_apothecary.clone());
    if let Some(question) = asked {
        m.pending = Some(Pending::Apothecary(question));
    }
    Ok(())
}

pub fn adopt(m: &mut Match, pending: Option<Pending>) -> Flow {
    restore_turn_manager(m);
    m.pending = pending;
    Ok(())
}
