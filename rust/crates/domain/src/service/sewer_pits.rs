use alloc::format;

use crate::{
    events::{CasualtyCause, Event, PlayerCasualtyInflicted, PlayerClimbedOutOfPit},
    game::{Flow, Match},
    ids::PlayerId,
    operations::{
        casualty_operation::{Casualty, CasualtyOutcome, add_casualty},
        injury_verdict::roll_casualty,
    },
    rules::{
        injury_rules::injury_table_for,
        pitch_squares::nearest_free_square,
        player_location::{PlayerDestination, move_player_to_box},
    },
    square::Square,
    state::words::{Phase, Status},
};

const DROWNS_ON: i32 = 1;
const STAYS_UP_TO: i32 = 3;

#[derive(Clone, Copy)]
struct Sunk {
    player: PlayerId,
    pit: Square,
}

fn climb_out(m: &mut Match, sunk: Sunk) -> Flow {
    let Sunk { player, pit } = sunk;
    let Some(to) = nearest_free_square(&m.format, pit, |square| m.player_at(square).is_some())
    else {
        return Ok(());
    };
    move_player_to_box(
        m,
        player,
        PlayerDestination::Pitch {
            position: to,
            status: Status::Active,
        },
    )?;
    m.emit(Event::PlayerClimbedOutOfPit(PlayerClimbedOutOfPit {
        player,
        pit,
        to,
    }))
}

fn pit_casualty(m: &mut Match, player: PlayerId) -> Flow {
    move_player_to_box(m, player, PlayerDestination::Casualty)?;
    m.emit(Event::PlayerCasualtyInflicted(PlayerCasualtyInflicted {
        causer: None,
        victim: player,
        cause: CasualtyCause::Special,
        spp_eligible: false,
    }))?;
    let table = injury_table_for(m, m.find_team(m.player(player)?.team));
    let outcome = CasualtyOutcome::Rolled(roll_casualty(m, player, table)?);
    add_casualty(
        m,
        Casualty {
            player,
            outcome,
            caused_by: None,
            cause: None,
        },
    )
}

pub fn roll_sewer_pits(m: &mut Match) -> Flow<bool> {
    if m.phase != Phase::Play {
        return Ok(false);
    }
    let mut has_queued = false;
    for player in m.everyone_ids() {
        let sunk = m.player(player)?;
        let Some(pit) = sunk.pit else {
            continue;
        };
        let (reason, team) = (format!("Sewer Pit ({})", sunk.name()), sunk.team);
        let roll = m.roll_d6(&reason, Some(team))?;
        if roll <= DROWNS_ON {
            pit_casualty(m, player)?;
            has_queued = true;
        } else if roll > STAYS_UP_TO {
            climb_out(m, Sunk { player, pit })?;
        }
    }
    Ok(has_queued)
}
