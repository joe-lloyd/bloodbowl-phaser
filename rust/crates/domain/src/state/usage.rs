use alloc::{format, string::String, vec::Vec};

use crate::{
    ids::{PlayerId, TeamId},
    json::{Json, Record},
    skill::Skill,
    wire::{Key as _, Names, Read, Wire, record},
    words::words,
};

words!(Period { FirstHalf = "h1", SecondHalf = "h2", ExtraTime = "et" });

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum UsageStage {
    Turn,
    Kickoff,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub struct UsageTurn {
    pub team: Option<TeamId>,
    pub number: i32,
    pub period: Period,
    pub stage: UsageStage,
}

const KICKOFF: &str = "kickoff:";

fn team_in(text: &str, names: &Names) -> Option<(Option<TeamId>, UsageStage)> {
    if text.is_empty() {
        return Some((None, UsageStage::Turn));
    }
    if let Some(team) = TeamId::find(text, names) {
        return Some((Some(team), UsageStage::Turn));
    }
    let twice = text.strip_prefix(KICKOFF)?;
    let (team, _) = twice.split_at_checked(twice.len().saturating_sub(1) / 2)?;
    Some((TeamId::find(team, names), UsageStage::Kickoff))
}

fn usage_turn(text: &str, names: &Names) -> Option<UsageTurn> {
    let (rest, period) = text.rsplit_once(':')?;
    let (teams, number) = rest.rsplit_once(':')?;
    let (team, stage) = team_in(teams, names)?;
    Some(UsageTurn {
        team,
        number: number.parse().ok()?,
        period: Period::from_word(period)?,
        stage,
    })
}

impl Wire for UsageTurn {
    fn to_json(&self, names: &Names) -> Json {
        let Self {
            team,
            number,
            period,
            stage,
        } = *self;
        let team = team.map_or("", |team| team.name(names));
        Json::Text(match stage {
            UsageStage::Turn => format!("{team}:{number}:{period}"),
            UsageStage::Kickoff => format!("{KICKOFF}{team}:{team}:{number}:{period}"),
        })
    }

    fn from_json(json: &Json, names: &Names) -> Read<Self> {
        json.text()
            .and_then(|text| usage_turn(text, names))
            .ok_or_else(|| format!("unknown turn {json:?}"))
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub struct SkillUse {
    pub player: PlayerId,
    pub skill: Skill,
}

impl SkillUse {
    fn key(self, names: &Names) -> String {
        format!("{}|{}", self.player.name(names), self.skill)
    }

    fn read(text: &str, names: &Names) -> Read<Self> {
        let found = text.rsplit_once('|').and_then(|(player, skill)| {
            Some(Self {
                player: PlayerId::find(player, names)?,
                skill: Skill::from_word(skill)?,
            })
        });
        found.ok_or_else(|| format!("unknown skill use {text}"))
    }
}

impl Wire for SkillUse {
    fn to_json(&self, names: &Names) -> Json {
        Json::Text(self.key(names))
    }

    fn from_json(json: &Json, names: &Names) -> Read<Self> {
        Self::read(json.text().unwrap_or_default(), names)
    }
}

#[derive(Clone, Debug, Default, PartialEq, Hash)]
pub struct SkillUses(pub Vec<(SkillUse, i32)>);

impl Wire for SkillUses {
    fn to_json(&self, names: &Names) -> Json {
        Json::Record(
            self.0
                .iter()
                .map(|(used, times)| (used.key(names), times.to_json(names)))
                .collect(),
        )
    }

    fn from_json(json: &Json, names: &Names) -> Read<Self> {
        let empty = Record::new();
        let uses = json.record().unwrap_or(&empty).iter();
        let read = |(key, times): (&String, &Json)| {
            Ok((SkillUse::read(key, names)?, i32::from_json(times, names)?))
        };
        uses.map(read).collect::<Read<Vec<_>>>().map(Self)
    }
}

record!(#[derive(Hash)] TurnUsage { turn: UsageTurn = "turn", teams: Vec<TeamId> = "teams", once: Vec<SkillUse> = "once", uses: SkillUses = "uses" });

impl TurnUsage {
    #[must_use]
    pub const fn new(turn: UsageTurn) -> Self {
        Self {
            turn,
            teams: Vec::new(),
            once: Vec::new(),
            uses: SkillUses(Vec::new()),
        }
    }

    #[must_use]
    pub fn times(&self, used: SkillUse) -> i32 {
        self.uses
            .0
            .iter()
            .find(|(held, _)| *held == used)
            .map_or(0, |(_, times)| *times)
    }

    pub fn count(&mut self, used: SkillUse) {
        match self.uses.0.iter_mut().find(|(held, _)| *held == used) {
            Some((_, times)) => *times = times.saturating_add(1),
            None => self.uses.0.push((used, 1)),
        }
    }
}
