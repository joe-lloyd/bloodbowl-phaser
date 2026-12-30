use alloc::{format, sync::Arc};

use crate::{
    game::{Flow, Match},
    ids::TeamId,
    table::Table,
};

const SHOOTOUT_ROLL_OFFS: i32 = 5;

pub fn undecided(m: &Match) -> Flow<bool> {
    let (home, away) = m.pair()?;
    Ok(m.is_knockout && m.score.count(home) == m.score.count(away))
}

pub fn roll_off(m: &mut Match, label: &str, (home, away): (TeamId, TeamId)) -> Flow<TeamId> {
    let home_name = Arc::clone(&m.team(home)?.card.name);
    let away_name = Arc::clone(&m.team(away)?.card.name);
    loop {
        let first = m.roll_d6(&format!("{label} ({home_name})"), Some(home))?;
        let second = m.roll_d6(&format!("{label} ({away_name})"), Some(away))?;
        if first != second {
            return Ok(if first > second { home } else { away });
        }
    }
}

pub fn penalty_shootout(m: &mut Match) -> Flow<Table<TeamId, i32>> {
    let (home, away) = m.pair()?;
    let mut won: Table<TeamId, i32> = [(home, 0), (away, 0)].into_iter().collect();
    for kick in 1..=SHOOTOUT_ROLL_OFFS {
        let winner = roll_off(m, &format!("Penalty {kick}"), (home, away))?;
        won.add(winner, 1);
    }
    Ok(won)
}
