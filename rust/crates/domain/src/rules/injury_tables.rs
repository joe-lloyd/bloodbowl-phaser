use crate::{
    events::InjuryResult,
    state::{
        player::Stats,
        questions::{CasualtyGrade, CasualtyType},
        words::{Injury, Stat},
    },
    variants::InjuryTable,
    words::words,
};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum InjuryTableKind {
    Standard,
    Stunty,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Knockout {
    Ordinary,
    Serious,
}

words!(InjuryBand {
    Stunned = "stunned", Ko = "ko", SeriousKo = "serious-ko", BadlyHurt = "badly-hurt",
    SeriouslyHurt = "seriously-hurt", Dead = "dead", CasualtyRoll = "casualty-roll",
});

const BEACH_STUNNED_UP_TO: i32 = 7;

const fn stunned_up_to(kind: InjuryTableKind) -> i32 {
    match kind {
        InjuryTableKind::Standard => 7,
        InjuryTableKind::Stunty => 6,
    }
}

const fn casualty_band(table: InjuryTable, total: i32) -> InjuryBand {
    match (table, total) {
        (InjuryTable::BeachBowl, _) => InjuryBand::SeriousKo,
        (InjuryTable::Sevens, ..=10) | (InjuryTable::Standard, ..=9) => InjuryBand::BadlyHurt,
        (InjuryTable::Sevens, 11) => InjuryBand::SeriouslyHurt,
        (InjuryTable::Sevens, _) => InjuryBand::Dead,
        (InjuryTable::Standard, _) => InjuryBand::CasualtyRoll,
    }
}

#[must_use]
pub const fn injury_band(table: InjuryTable, kind: InjuryTableKind, total: i32) -> InjuryBand {
    let first_ko = lowest_ko(table, kind);
    if total < first_ko {
        InjuryBand::Stunned
    } else if total <= first_ko.saturating_add(1) {
        InjuryBand::Ko
    } else {
        casualty_band(table, total)
    }
}

#[must_use]
pub const fn lowest_ko(table: InjuryTable, kind: InjuryTableKind) -> i32 {
    match table {
        InjuryTable::BeachBowl => BEACH_STUNNED_UP_TO.saturating_add(1),
        InjuryTable::Sevens | InjuryTable::Standard => stunned_up_to(kind).saturating_add(1),
    }
}

#[must_use]
pub const fn knockout_recovery_target(table: InjuryTable, knockout: Knockout) -> i32 {
    match (table, knockout) {
        (InjuryTable::Sevens | InjuryTable::Standard, _) => 4,
        (InjuryTable::BeachBowl, Knockout::Serious) => 5,
        (InjuryTable::BeachBowl, Knockout::Ordinary) => 3,
    }
}

#[must_use]
pub const fn casualty_grade(total: i32) -> CasualtyGrade {
    match total {
        ..=8 => CasualtyGrade::BadlyHurt,
        9..=10 => CasualtyGrade::SeriouslyHurt,
        11..=12 => CasualtyGrade::SeriousInjury,
        13..=14 => CasualtyGrade::LastingInjury,
        15.. => CasualtyGrade::Dead,
    }
}

#[must_use]
pub fn milder_grade(a: CasualtyGrade, b: CasualtyGrade) -> CasualtyGrade {
    a.min(b)
}

#[must_use]
pub const fn casualty_grade_injuries(grade: CasualtyGrade) -> &'static [Injury] {
    match grade {
        CasualtyGrade::BadlyHurt => &[Injury::BadlyHurt],
        CasualtyGrade::SeriouslyHurt | CasualtyGrade::LastingInjury => &[Injury::MissNextGame],
        CasualtyGrade::SeriousInjury => &[Injury::NigglingInjury, Injury::MissNextGame],
        CasualtyGrade::Dead => &[Injury::Dead],
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct LastingInjury {
    pub name: &'static str,
    pub stat: Stat,
    pub injury: Injury,
}

#[must_use]
pub const fn lasting_injury_of(stat: Stat) -> LastingInjury {
    let (name, injury) = match stat {
        Stat::Av => ("Head Injury", Injury::StatDecreaseAv),
        Stat::Ma => ("Smashed Knee", Injury::StatDecreaseMa),
        Stat::Pa => ("Broken Arm", Injury::StatDecreasePa),
        Stat::Ag => ("Dislocated Hip", Injury::StatDecreaseAg),
        Stat::St => ("Broken Shoulder", Injury::StatDecreaseSt),
    };
    LastingInjury { name, stat, injury }
}

#[must_use]
pub const fn lasting_injury(d6: i32) -> LastingInjury {
    lasting_injury_of(match d6 {
        ..=2 => Stat::Av,
        3 => Stat::Ma,
        4 => Stat::Pa,
        5 => Stat::Ag,
        6.. => Stat::St,
    })
}

const NO_TARGET: i32 = 0;
const WORST_TARGET: i32 = 6;
const WORST_AV: i32 = 3;
const WORST_VALUE: i32 = 1;

pub fn reduce_characteristic(stats: &mut Stats, stat: Stat) -> bool {
    let value = stats.get(stat);
    let (can_fall, step) = match stat {
        Stat::Ag | Stat::Pa => (value != NO_TARGET && value < WORST_TARGET, 1),
        Stat::Av => (value > WORST_AV, -1),
        Stat::Ma | Stat::St => (value > WORST_VALUE, -1),
    };
    if can_fall {
        stats.add(stat, step);
    }
    can_fall
}

pub(crate) const fn casualty_type(result: InjuryResult) -> CasualtyType {
    match result {
        InjuryResult::Stunned | InjuryResult::Ko | InjuryResult::BadlyHurt => {
            CasualtyType::BadlyHurt
        }
        InjuryResult::SeriouslyHurt => CasualtyType::SeriouslyHurt,
        InjuryResult::Dead => CasualtyType::Dead,
    }
}

#[cfg(test)]
mod tests {
    use alloc::vec::Vec;

    use super::{
        InjuryBand::{self, BadlyHurt, CasualtyRoll, Dead, Ko, SeriousKo, SeriouslyHurt, Stunned},
        InjuryTableKind::{self, Standard, Stunty},
        Knockout, casualty_grade, injury_band, knockout_recovery_target, lasting_injury,
        reduce_characteristic,
    };
    use crate::{
        state::{
            player::Stats,
            questions::CasualtyGrade,
            words::Stat::{self, Ag, Av, Ma, Pa, St},
        },
        variants::InjuryTable,
    };

    #[test]
    fn injury_rolls_from_6_to_12() {
        let table: [((InjuryTable, InjuryTableKind), [InjuryBand; 7]); 6] = [
            (
                (InjuryTable::Sevens, Standard),
                [Stunned, Stunned, Ko, Ko, BadlyHurt, SeriouslyHurt, Dead],
            ),
            (
                (InjuryTable::Sevens, Stunty),
                [Stunned, Ko, Ko, BadlyHurt, BadlyHurt, SeriouslyHurt, Dead],
            ),
            (
                (InjuryTable::Standard, Standard),
                [
                    Stunned,
                    Stunned,
                    Ko,
                    Ko,
                    CasualtyRoll,
                    CasualtyRoll,
                    CasualtyRoll,
                ],
            ),
            (
                (InjuryTable::Standard, Stunty),
                [
                    Stunned,
                    Ko,
                    Ko,
                    BadlyHurt,
                    CasualtyRoll,
                    CasualtyRoll,
                    CasualtyRoll,
                ],
            ),
            (
                (InjuryTable::BeachBowl, Standard),
                [Stunned, Stunned, Ko, Ko, SeriousKo, SeriousKo, SeriousKo],
            ),
            (
                (InjuryTable::BeachBowl, Stunty),
                [Stunned, Stunned, Ko, Ko, SeriousKo, SeriousKo, SeriousKo],
            ),
        ];
        for ((rules, kind), expected) in table {
            let bands: Vec<InjuryBand> = (6..=12)
                .map(|total| injury_band(rules, kind, total))
                .collect();
            assert_eq!(bands, expected, "{rules:?} {kind:?}");
        }
    }

    #[test]
    fn casualty_rolls_on_a_d16() {
        let grades: Vec<CasualtyGrade> = [8, 9, 10, 11, 12, 13, 14, 15]
            .into_iter()
            .map(casualty_grade)
            .collect();
        assert_eq!(
            grades,
            [
                CasualtyGrade::BadlyHurt,
                CasualtyGrade::SeriouslyHurt,
                CasualtyGrade::SeriouslyHurt,
                CasualtyGrade::SeriousInjury,
                CasualtyGrade::SeriousInjury,
                CasualtyGrade::LastingInjury,
                CasualtyGrade::LastingInjury,
                CasualtyGrade::Dead,
            ]
        );
        let lasting: Vec<Stat> = (1..=6).map(|roll| lasting_injury(roll).stat).collect();
        assert_eq!(lasting, [Av, Av, Ma, Pa, Ag, St]);
    }

    #[test]
    fn knocked_out_players_come_back_on() {
        let targets = [
            (InjuryTable::Sevens, Knockout::Ordinary, 4),
            (InjuryTable::BeachBowl, Knockout::Ordinary, 3),
            (InjuryTable::BeachBowl, Knockout::Serious, 5),
        ];
        for (table, knockout, target) in targets {
            assert_eq!(knockout_recovery_target(table, knockout), target);
        }
    }

    #[test]
    fn a_characteristic_stops_at_its_worst() {
        let table = [
            (Ma, 2, Some(1)),
            (Ma, 1, None),
            (St, 2, Some(1)),
            (St, 1, None),
            (Av, 4, Some(3)),
            (Av, 3, None),
            (Ag, 5, Some(6)),
            (Ag, 6, None),
            (Pa, 5, Some(6)),
            (Pa, 0, None),
        ];
        for (stat, before, after) in table {
            let mut stats = Stats::default();
            stats.set(stat, before);
            let has_fallen = reduce_characteristic(&mut stats, stat);
            assert_eq!(
                has_fallen.then(|| stats.get(stat)),
                after,
                "{stat:?} {before}"
            );
        }
    }
}
