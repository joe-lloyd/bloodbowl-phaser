use alloc::{format, sync::Arc, vec::Vec};

use crate::{
    game::{Flow, Match, invalid_roll},
    ids::TeamId,
    state::inducements::{Prayer, PrayerRoll},
};

fn prayer_for_roll(roll: i32) -> Flow<Prayer> {
    let place = usize::try_from(roll.saturating_sub(1)).ok();
    let prayer = place.and_then(|place| Prayer::ALL.get(place)).copied();
    prayer.map_or_else(|| invalid_roll("No Prayer to Nuffle for roll", roll), Ok)
}

pub fn roll_prayers_to_nuffle(m: &mut Match, team: TeamId, count: i32) -> Flow<Vec<PrayerRoll>> {
    let key = Arc::clone(&m.team(team)?.card.key);
    let again = format!("Prayers to Nuffle re-roll ({key})");
    let wanted = usize::try_from(count).unwrap_or(0).min(Prayer::ALL.len());
    let mut records: Vec<PrayerRoll> = Vec::new();
    while records.len() < wanted {
        let mut rejected = Vec::new();
        let mut result = m.roll_d8(&format!("Prayers to Nuffle ({key})"), Some(team))?;
        while let Some(taken) = records.iter().find(|record| record.result == result) {
            rejected.push(taken.result);
            result = m.roll_d8(&again, Some(team))?;
        }
        records.push(PrayerRoll {
            team,
            rejected,
            result,
            prayer: prayer_for_roll(result)?,
        });
    }
    Ok(records)
}
