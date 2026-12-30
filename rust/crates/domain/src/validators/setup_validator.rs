use super::setup_restrictions::{
    SetupFacts, ValidationResult, setup_restrictions, setup_validation, short_handed_message,
};
use crate::{
    rules::square_set::SquareSet,
    square::Square,
    state::{setup::Restriction, words::RestrictionId},
    variants::{Format, Frame, Span},
    wire::record,
};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct SetupPlayerLimits {
    pub minimum: i32,
    pub maximum: i32,
}

record!(
    #[derive(Copy, Eq)]
    SetupZone {
        min_x: i8 = "minX",
        max_x: i8 = "maxX",
        min_y: i8 = "minY",
        max_y: i8 = "maxY"
    }
);

#[derive(Clone, Copy)]
pub struct ValidatePlacementArgs<'a> {
    pub candidate: Square,
    pub current_positions: &'a [Square],
    pub frame: Frame,
    pub available_player_count: i32,
    pub limits: Option<SetupPlayerLimits>,
}

#[derive(Clone, Copy)]
pub struct ValidateFrameFormationArgs<'a> {
    pub positions: &'a [Square],
    pub frame: Frame,
    pub available_player_count: i32,
    pub limits: Option<SetupPlayerLimits>,
}

pub(crate) const fn on_centre_line(frame: Frame, square: Square) -> bool {
    frame.on_scrimmage(square) && frame.in_centre_strip(square)
}

#[must_use]
pub fn is_in_setup_zone(format: &Format, square: Square, frame: Frame) -> bool {
    format.layout.obstacle_at(square).is_none() && frame.in_setup_section(square)
}

#[must_use]
pub fn get_setup_zone(format: &Format, frame: Frame) -> SetupZone {
    let (min, max) = frame.block_of(Span::new(0, frame.arm.scrimmage), frame.arm.setup_across);
    SetupZone {
        min_x: min.x,
        max_x: max.x,
        min_y: 0,
        max_y: format.layout.rows.saturating_sub(1),
    }
}

const PLACEMENT_RULES: [RestrictionId; 5] = [
    RestrictionId::NeutralZone,
    RestrictionId::SetupArea,
    RestrictionId::DuplicateSquare,
    RestrictionId::MaxSeven,
    RestrictionId::WideZoneLimit,
];

fn is_about_placement(id: RestrictionId) -> bool {
    PLACEMENT_RULES.contains(&id)
}

#[must_use]
pub fn validate_placement(format: &Format, args: ValidatePlacementArgs) -> ValidationResult {
    let ValidatePlacementArgs {
        candidate,
        current_positions,
        frame,
        available_player_count,
        limits,
    } = args;
    let positions = [current_positions, &[candidate]].concat();
    let formation = ValidateFrameFormationArgs {
        positions: &positions,
        frame,
        available_player_count,
        limits,
    };
    let mut restrictions = validate_frame_formation(format, formation).restrictions;
    restrictions.retain(|rule| is_about_placement(rule.id));
    let min_on_line = format.rules.setup.min_on_line_of_scrimmage;
    if available_player_count < min_on_line {
        restrictions.push(Restriction {
            id: RestrictionId::ShortHandedLine,
            satisfied: on_centre_line(frame, candidate),
            message: short_handed_message(min_on_line),
            summary: None,
            wide_zones: None,
            satisfiable: true,
        });
    }
    setup_validation(restrictions)
}

fn count(positions: &[Square], does_match: impl Fn(Square) -> bool) -> i32 {
    positions
        .iter()
        .map(|&square| i32::from(does_match(square)))
        .sum()
}

fn unique_count(positions: &[Square]) -> i32 {
    let mut seen = SquareSet::default();
    count(positions, |_| true)
        - positions
            .iter()
            .map(|&square| {
                let is_repeated = seen.has(square);
                seen.insert(square);
                i32::from(is_repeated)
            })
            .sum::<i32>()
}

#[must_use]
pub fn validate_frame_formation(
    format: &Format,
    args: ValidateFrameFormationArgs,
) -> ValidationResult {
    let ValidateFrameFormationArgs {
        positions,
        frame,
        available_player_count,
        limits,
    } = args;
    let rules = format.rules.setup;
    let required_count = limits.map_or(
        available_player_count.max(0).min(rules.max_on_pitch),
        |limits| limits.minimum,
    );
    let in_wide_zone = |zone| count(positions, |square| frame.wide_zone_of(square) == Some(zone));
    setup_validation(setup_restrictions(SetupFacts {
        placed_count: count(positions, |_| true),
        unique_count: unique_count(positions),
        required_count,
        maximum_count: limits.map_or(required_count, |limits| limits.maximum),
        configured_maximum: rules.max_on_pitch,
        available_count: available_player_count,
        top_wide_count: in_wide_zone(0),
        bottom_wide_count: in_wide_zone(1),
        on_centre_los: count(positions, |square| on_centre_line(frame, square)),
        is_in_neutral_zone: positions
            .iter()
            .any(|&square| frame.in_no_mans_land(square)),
        is_in_setup_area: positions
            .iter()
            .all(|&square| is_in_setup_zone(format, square, frame)),
        min_on_los: rules.min_on_line_of_scrimmage,
        max_per_wide_zone: rules.max_per_wide_zone,
    }))
}

#[cfg(test)]
mod tests {
    use alloc::vec::Vec;

    use super::{
        SetupPlayerLimits, ValidateFrameFormationArgs, ValidatePlacementArgs,
        validate_frame_formation, validate_placement,
    };
    use crate::{
        square::Square,
        state::words::RestrictionId::{
            self, DuplicateSquare, LineOfScrimmage, MaxSeven, NeutralZone, RequiredPlayerCount,
            SetupArea, ShortHandedLine, WideZoneLimit,
        },
        variants::{Format, Frame},
    };

    type Change = (usize, (i8, i8));
    type Limits = Option<(i32, i32)>;
    type Side<'a> = (&'a [Square], i32, Limits);

    const SEVEN: [(i8, i8); 7] = [(6, 3), (6, 5), (6, 7), (5, 1), (5, 9), (3, 5), (0, 5)];

    fn home() -> (Format, Frame) {
        let format = Format::of(None, None);
        let frame = *format.layout.frames.first().unwrap();
        (format, frame)
    }

    fn with(changes: &[Change]) -> Vec<Square> {
        let mut squares = SEVEN;
        for &(place, square) in changes {
            squares[place] = square;
        }
        squares.map(|(x, y)| Square::new(x, y)).to_vec()
    }

    fn missed(positions: &[Square], available: i32, limits: Limits) -> Vec<RestrictionId> {
        let (format, frame) = home();
        let args = ValidateFrameFormationArgs {
            positions,
            frame,
            available_player_count: available,
            limits: limits.map(|(minimum, maximum)| SetupPlayerLimits { minimum, maximum }),
        };
        validate_frame_formation(&format, args)
            .restrictions
            .into_iter()
            .filter(|rule| rule.satisfiable && !rule.satisfied)
            .map(|rule| rule.id)
            .collect()
    }

    #[test]
    fn what_a_sevens_formation_breaks() {
        let table: [(&[Change], &[RestrictionId]); 7] = [
            (&[], &[]),
            (&[(6, (3, 5))], &[DuplicateSquare]),
            (&[(6, (4, 2))], &[]),
            (&[(6, (4, 1))], &[WideZoneLimit]),
            (&[(0, (5, 3))], &[LineOfScrimmage]),
            (&[(0, (6, 1)), (3, (4, 4))], &[LineOfScrimmage]),
            (&[(6, (7, 5))], &[NeutralZone, SetupArea]),
        ];
        for (changes, expected) in table {
            assert_eq!(missed(&with(changes), 11, None), expected, "{changes:?}");
        }
        assert_eq!(missed(&with(&[(6, (13, 5))]), 11, None), [SetupArea]);
    }

    #[test]
    fn how_many_players_a_team_fields() {
        let line = [(6, 4), (6, 5)].map(|(x, y)| Square::new(x, y));
        let table: [(Side, &[RestrictionId]); 7] = [
            ((&with(&[]), 7, None), &[]),
            ((&with(&[])[..6], 7, None), &[RequiredPlayerCount]),
            ((&with(&[])[..6], 6, None), &[]),
            ((&with(&[]), 6, None), &[MaxSeven, RequiredPlayerCount]),
            ((&with(&[]), 9, Some((6, 8))), &[]),
            ((&line, 2, None), &[]),
            (
                (&line[..1], 2, None),
                &[ShortHandedLine, RequiredPlayerCount],
            ),
        ];
        for ((positions, available, limits), expected) in table {
            let count = positions.len();
            assert_eq!(
                missed(positions, available, limits),
                expected,
                "{count} of {available}"
            );
        }
    }

    #[test]
    fn a_short_handed_team_fills_the_line_first() {
        let (format, frame) = home();
        let table = [((6, 5), 2, true), ((5, 5), 2, false), ((5, 5), 3, true)];
        for ((x, y), available_player_count, expected) in table {
            let args = ValidatePlacementArgs {
                candidate: Square::new(x, y),
                current_positions: &[],
                frame,
                available_player_count,
                limits: None,
            };
            let found = validate_placement(&format, args).valid;
            assert_eq!(found, expected, "{x}, {y} with {available_player_count}");
        }
    }
}
