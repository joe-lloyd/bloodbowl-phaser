use alloc::{
    format,
    string::{String, ToString},
    vec::Vec,
};

use crate::{
    events::{Event, Rolled},
    game::{Flow, Match, Voice},
    ids::TeamId,
    json::Json,
    state::{questions::BlockDie, words::BlockFace},
};

const FACES: [BlockFace; 6] = [
    BlockFace::Skull,
    BlockFace::BothDown,
    BlockFace::Push,
    BlockFace::Push,
    BlockFace::Pow,
    BlockFace::PowDodge,
];

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Check<'a> {
    pub reason: &'a str,
    pub target: i32,
    pub modifier: i32,
    pub player: Option<&'a str>,
    pub team: Option<TeamId>,
}

struct Several<'a> {
    reason: &'a str,
    count: usize,
    team: Option<TeamId>,
    ending: fn(i32) -> String,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Checked {
    pub success: bool,
    pub roll: i32,
    pub effective_total: i32,
    pub needed: i32,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct ArmourCheck<'a> {
    pub armour: i32,
    pub player: Option<&'a str>,
    pub team: Option<TeamId>,
    pub modifier: i32,
    pub roll_type: Option<&'a str>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct TwoDice {
    pub first: i32,
    pub second: i32,
}

impl TwoDice {
    #[must_use]
    pub const fn total(self) -> i32 {
        self.first.saturating_add(self.second)
    }

    fn json(self) -> Json {
        whole_list(&[self.first, self.second])
    }
}

fn whole(value: i32) -> Json {
    Json::Whole(i64::from(value))
}

fn whole_list(values: &[i32]) -> Json {
    Json::List(values.iter().map(|&value| whole(value)).collect())
}

fn joined(values: &[i32], between: &str) -> String {
    values
        .iter()
        .map(ToString::to_string)
        .collect::<Vec<_>>()
        .join(between)
}

fn signed(modifier: i32) -> String {
    match modifier {
        0 => String::new(),
        1.. => String::from(" +") + &modifier.to_string(),
        _ => String::from(" ") + &modifier.to_string(),
    }
}

#[must_use]
pub fn required_roll(target: i32, modifier: i32) -> i32 {
    target.saturating_sub(modifier).clamp(2, 6)
}

impl Match {
    fn tell_roll(&mut self, rolled: impl FnOnce(i64) -> Rolled) -> Flow {
        if self.voice == Voice::Silent {
            return Ok(());
        }
        let seed = self.dice.current();
        self.emit(Event::DiceRoll(rolled(seed)))
    }

    fn single(
        &mut self,
        reason: &str,
        (roll, dice): (i32, &str),
        team: Option<TeamId>,
    ) -> Flow<i32> {
        self.tell_roll(|seed| Rolled {
            roll_type: reason.into(),
            dice_type: dice.into(),
            value: whole(roll),
            total: roll,
            description: format!("{reason}: {roll}"),
            result_state: "none".into(),
            team,
            context: None,
            seed: Some(seed),
        })?;
        Ok(roll)
    }

    pub fn roll_d3(&mut self, reason: &str, team: Option<TeamId>) -> Flow<i32> {
        let roll = self.dice.die(6).saturating_add(1) / 2;
        self.single(reason, (roll, "1d3"), team)
    }

    pub fn roll_d6(&mut self, reason: &str, team: Option<TeamId>) -> Flow<i32> {
        let roll = self.dice.die(6);
        self.single(reason, (roll, "1d6"), team)
    }

    pub fn roll_d8(&mut self, reason: &str, team: Option<TeamId>) -> Flow<i32> {
        let roll = self.dice.die(8);
        self.single(reason, (roll, "1d8"), team)
    }

    pub fn roll_d16(&mut self, reason: &str, team: Option<TeamId>) -> Flow<i32> {
        let roll = self.dice.die(16);
        self.single(reason, (roll, "1d16"), team)
    }

    fn dice_of(&mut self, count: usize, sides: u16) -> Vec<i32> {
        (0..count).map(|_| self.dice.die(sides)).collect()
    }

    fn several(&mut self, sides: u16, told: &Several) -> Flow<Vec<i32>> {
        let &Several {
            reason,
            count,
            team,
            ending,
        } = told;
        let rolls = self.dice_of(count, sides);
        let total: i32 = rolls.iter().sum();
        self.tell_roll(|seed| Rolled {
            roll_type: reason.into(),
            dice_type: format!("{count}d{sides}"),
            value: whole_list(&rolls),
            total,
            description: format!("{reason}: {}{}", joined(&rolls, ", "), ending(total)),
            result_state: "none".into(),
            team,
            context: None,
            seed: Some(seed),
        })?;
        Ok(rolls)
    }

    fn two(&mut self) -> TwoDice {
        TwoDice {
            first: self.dice.die(6),
            second: self.dice.die(6),
        }
    }

    pub fn roll_multiple_d6(
        &mut self,
        reason: &str,
        count: usize,
        team: Option<TeamId>,
    ) -> Flow<Vec<i32>> {
        self.several(
            6,
            &Several {
                reason,
                count,
                team,
                ending: |total| format!(" (Total: {total})"),
            },
        )
    }

    pub fn roll_multiple_d8(
        &mut self,
        reason: &str,
        count: usize,
        team: Option<TeamId>,
    ) -> Flow<Vec<i32>> {
        self.several(
            8,
            &Several {
                reason,
                count,
                team,
                ending: |_| String::new(),
            },
        )
    }

    fn tell_two(&mut self, reason: &str, dice: TwoDice, team: Option<TeamId>) -> Flow<i32> {
        let total = dice.total();
        self.tell_roll(|seed| Rolled {
            roll_type: reason.into(),
            dice_type: "2d6".into(),
            value: dice.json(),
            total,
            description: format!("{reason}: {} + {} = {total}", dice.first, dice.second),
            result_state: "none".into(),
            team,
            context: None,
            seed: Some(seed),
        })?;
        Ok(total)
    }

    pub fn roll_2d6(&mut self, reason: &str, team: Option<TeamId>) -> Flow<i32> {
        let dice = self.two();
        self.tell_two(reason, dice, team)
    }

    pub fn settle_2d6(&mut self, reason: &str, total: i32) -> Flow<i32> {
        let second = total.div_euclid(2);
        let first = total.saturating_sub(second);
        self.tell_two(reason, TwoDice { first, second }, None)
    }

    pub fn roll_lower_of_2d6(&mut self, reason: &str, team: Option<TeamId>) -> Flow<i32> {
        let dice = self.two();
        let lower = dice.first.min(dice.second);
        self.tell_roll(|seed| Rolled {
            roll_type: reason.into(),
            dice_type: "2d6".into(),
            value: dice.json(),
            total: lower,
            description: format!("{reason}: {}, {} (lower: {lower})", dice.first, dice.second),
            result_state: "none".into(),
            team,
            context: None,
            seed: Some(seed),
        })?;
        Ok(lower)
    }

    pub fn roll_block_dice(&mut self, count: usize, team: Option<TeamId>) -> Flow<Vec<BlockDie>> {
        let faces: Vec<BlockFace> = self
            .dice_of(count, 6)
            .into_iter()
            .filter_map(|roll| usize::try_from(roll.saturating_sub(1)).ok())
            .filter_map(|place| FACES.get(place).copied())
            .collect();
        self.tell_roll(|seed| Rolled {
            roll_type: "Block Roll".into(),
            dice_type: format!("{count}D Block"),
            value: Json::List(
                faces
                    .iter()
                    .map(|face| Json::Text(face.word().into()))
                    .collect(),
            ),
            total: i32::try_from(count).unwrap_or(0),
            description: format!(
                "Rolled {count} block dice: {}",
                faces
                    .iter()
                    .map(|face| face.word())
                    .collect::<Vec<_>>()
                    .join(", ")
            ),
            result_state: "none".into(),
            team,
            context: None,
            seed: Some(seed),
        })?;
        Ok(faces.into_iter().map(BlockDie).collect())
    }

    pub fn roll_skill_check(&mut self, check: Check) -> Flow<Checked> {
        let roll = self.dice.die(6);
        let effective_total = roll.saturating_add(check.modifier).min(6);
        let success = roll == 6 || (roll != 1 && effective_total >= check.target);
        let needed = required_roll(check.target, check.modifier);
        self.tell_roll(|seed| {
            let reason = check.player.map_or_else(
                || check.reason.into(),
                |player| format!("{} ({player})", check.reason),
            );
            Rolled {
                description: format!("{reason}: {roll}, needs {needed}+"),
                roll_type: reason,
                dice_type: "1d6".into(),
                value: whole(roll),
                total: effective_total,
                result_state: if success { "success" } else { "failure" }.into(),
                team: check.team,
                context: Some(Json::Record(
                    [("target", check.target), ("modifier", check.modifier)]
                        .into_iter()
                        .map(|(key, value)| (key.into(), whole(value)))
                        .collect(),
                )),
                seed: Some(seed),
            }
        })?;
        Ok(Checked {
            success,
            roll,
            effective_total,
            needed,
        })
    }

    pub fn roll_armour_check(&mut self, check: ArmourCheck) -> Flow<(bool, TwoDice)> {
        let dice = self.two();
        let sum = dice.total().saturating_add(check.modifier);
        let broken = sum >= check.armour;
        self.tell_roll(|seed| {
            let (first, second, added, armour) = (
                dice.first,
                dice.second,
                signed(check.modifier),
                check.armour,
            );
            let label = check
                .player
                .map_or_else(|| "Armour".into(), |player| format!("{player} Armour"));
            Rolled {
                roll_type: check.roll_type.unwrap_or("Armor Check").into(),
                dice_type: "2d6".into(),
                value: dice.json(),
                total: dice.total(),
                description: check.roll_type.map_or_else(
                    || format!("{label}: {first}+{second}{added} = {sum} (AV {armour}+)"),
                    |kind| format!("{kind}: {first} + {second}{added} = {sum} (AV {armour}+)"),
                ),
                result_state: if broken { "success" } else { "failure" }.into(),
                team: check.team,
                context: None,
                seed: Some(seed),
            }
        })?;
        Ok((broken, dice))
    }

    pub fn roll_injury(
        &mut self,
        player: Option<&str>,
        team: Option<TeamId>,
        roll_type: Option<&str>,
    ) -> Flow<TwoDice> {
        let dice = self.two();
        self.tell_roll(|seed| {
            let (first, second, total) = (dice.first, dice.second, dice.total());
            let label =
                player.map_or_else(|| "Injury Roll".into(), |player| format!("{player} Injury"));
            Rolled {
                roll_type: roll_type.unwrap_or("Injury Roll").into(),
                dice_type: "2d6".into(),
                value: dice.json(),
                total,
                description: roll_type.map_or_else(
                    || format!("{label}: {first}+{second} = {total}"),
                    |kind| format!("{kind}: {first} + {second} = {total}"),
                ),
                result_state: "none".into(),
                team,
                context: None,
                seed: Some(seed),
            }
        })?;
        Ok(dice)
    }
}
