use alloc::{format, vec::Vec};

use crate::{
    game::{Flow, Match, fault},
    ids::TeamId,
    rules::{
        ball_flight::d8_offset,
        balls::{clear_balls, place_ball},
    },
    square::Square,
    state::turn::BallId,
};

pub fn centre_square(m: &mut Match, label: &str, taken: &[Square]) -> Flow<Square> {
    let layout = m.format.layout;
    let centre = Square::new(layout.cols / 2, layout.rows / 2);
    loop {
        let square = centre.plus(d8_offset(m.roll_d8(label, None)?)?);
        if !taken.contains(&square) {
            return Ok(square);
        }
    }
}

#[must_use]
pub(crate) fn ball_name(ball: BallId) -> u8 {
    ball.saturating_add(1)
}

pub fn place_opening_balls(m: &mut Match) -> Flow {
    let count = m.format.rules.format.ball_count;
    clear_balls(m, usize::try_from(count).unwrap_or(1))?;
    let mut taken = Vec::new();
    for ball in (0..).take(m.balls.len()) {
        let square = centre_square(m, &format!("Opening ball {}", ball_name(ball)), &taken)?;
        place_ball(m, ball, Some(square))?;
        taken.push(square);
    }
    Ok(())
}

fn roll_off_round(m: &mut Match, teams: &[TeamId]) -> Flow<Vec<TeamId>> {
    let mut rolls = Vec::with_capacity(teams.len());
    for &team in teams {
        let reason = format!("Roll-off ({})", m.team(team)?.name());
        rolls.push((team, m.roll_d6(&reason, Some(team))?));
    }
    let top = rolls.iter().map(|(_, roll)| *roll).max();
    Ok(rolls
        .into_iter()
        .filter(|(_, roll)| Some(*roll) == top)
        .map(|(team, _)| team)
        .collect())
}

pub fn roll_off(m: &mut Match, teams: Vec<TeamId>) -> Flow<TeamId> {
    let mut tied = teams;
    loop {
        tied = roll_off_round(m, &tied)?;
        match tied.as_slice() {
            [] => return fault("A roll-off needs at least one team."),
            &[winner] => return Ok(winner),
            _ => {}
        }
    }
}
