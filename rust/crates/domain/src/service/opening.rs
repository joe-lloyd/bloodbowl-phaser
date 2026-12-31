use crate::{
    game::{Flow, Match},
    service::inducements::restore_match_inducements,
    skills::reroll_arbiter::begin_half,
    state::{
        questions::Pending,
        words::{Phase, Status},
    },
};

fn restore_turn_manager(m: &mut Match) -> Flow {
    m.turns.counts = m
        .team_ids()
        .map(|team| (team, m.turns.counts.count(team)))
        .collect();
    m.turns.rotation = m.turns.rotation.filter(|&rotation| rotation != 1);
    turn_saved_stunned_over(m)
}

fn turn_saved_stunned_over(m: &mut Match) -> Flow {
    let saved = m.turns.stunned_at_start.get_or_insert_default().clone();
    if m.phase != Phase::Play {
        return Ok(());
    }
    for player in saved {
        if m.turn.activated.contains(&player) || !m.player(player)?.is(Status::Stunned) {
            continue;
        }
        m.player_mut(player)?.status = Status::Prone;
        m.turn.activated.push(player);
    }
    Ok(())
}

pub fn open(m: &mut Match) -> Flow {
    restore_turn_manager(m)?;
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
    restore_turn_manager(m)?;
    m.pending = pending;
    Ok(())
}
