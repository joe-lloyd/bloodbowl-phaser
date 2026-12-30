use crate::{
    game::{Flow, Match},
    service::inducements::restore_match_inducements,
    skills::reroll_arbiter::begin_half,
    state::{
        questions::{ApothecaryQuestion, Pending, SeenApothecary},
        words::Phase,
    },
};

fn restore_turn_manager(m: &mut Match) {
    m.turns.counts = m.team_ids().map(|team| (team, m.turns.counts.count(team))).collect();
    m.turns.stunned_at_start.get_or_insert_default();
    m.turns.rotation = m.turns.rotation.filter(|&rotation| rotation != 1);
}

fn seeded(asked: &ApothecaryQuestion) -> Pending {
    Pending::Apothecary(SeenApothecary {
        id: asked.id.clone(),
        chooser: asked.chooser,
        player: asked.player,
        result: asked.result,
        location: asked.location,
        position: asked.position,
        casualty: asked.casualty,
        casualty_roll: asked.casualty_roll,
        killer: asked.killer,
        arms_plague_ridden: asked.arms_plague_ridden,
    })
}

pub fn open(m: &mut Match) -> Flow {
    restore_turn_manager(m);
    if m.phase == Phase::Play {
        begin_half(m)?;
    }
    restore_match_inducements(m)?;
    let asked = m.inducements.as_ref().and_then(|inducements| inducements.pending_apothecary.as_ref());
    if let Some(pending) = asked.map(seeded) {
        m.pending = Some(pending);
    }
    Ok(())
}

pub fn adopt(m: &mut Match, pending: Option<Pending>) -> Flow {
    restore_turn_manager(m);
    m.pending = pending;
    Ok(())
}
