use alloc::{format, vec::Vec};

use crate::{
    game::{Flow, Match, fault},
    ids::TeamId,
    state::inducements::Measure,
};

fn measure_for_roll(roll: i32) -> Flow<Measure> {
    let place = usize::try_from(roll.saturating_sub(1)).ok();
    let measure = place.and_then(|place| Measure::ALL.get(place)).copied();
    measure.map_or_else(
        || fault(format!("No Desperate Measure for roll {roll}")),
        Ok,
    )
}

pub fn roll_desperate_measures(m: &mut Match, team: TeamId, count: i32) -> Flow<Vec<Measure>> {
    let reason = format!("Desperate Measures ({})", m.team(team)?.card.key);
    let wanted = usize::try_from(count).unwrap_or(0).min(Measure::ALL.len());
    let mut measures = Vec::new();
    while measures.len() < wanted {
        let measure = measure_for_roll(m.roll_d8(&reason, Some(team))?)?;
        if !measures.contains(&measure) {
            measures.push(measure);
        }
    }
    Ok(measures)
}
