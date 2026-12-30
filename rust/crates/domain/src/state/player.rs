use alloc::{string::String, sync::Arc, vec::Vec};

use crate::{
    ids::{PlayerId, TeamId},
    json::{Json, Record},
    skill::Skills,
    square::Square,
    state::words::{ConditionKind, Injury, KeyWord, PlayerKind, Stat, Status},
    wire::{Names, Read, Wire, record},
};

record!(
    #[derive(Copy, Default, Eq, Hash)]
    Stats {
        ma: i8 = "MA",
        st: i8 = "ST",
        ag: i8 = "AG",
        pa: i8 = "PA",
        av: i8 = "AV"
    }
);

impl Stats {
    #[must_use]
    pub fn get(&self, stat: Stat) -> i32 {
        i32::from(match stat {
            Stat::Ma => self.ma,
            Stat::St => self.st,
            Stat::Ag => self.ag,
            Stat::Pa => self.pa,
            Stat::Av => self.av,
        })
    }

    const fn held(&mut self, stat: Stat) -> &mut i8 {
        match stat {
            Stat::Ma => &mut self.ma,
            Stat::St => &mut self.st,
            Stat::Ag => &mut self.ag,
            Stat::Pa => &mut self.pa,
            Stat::Av => &mut self.av,
        }
    }

    pub fn add(&mut self, stat: Stat, delta: i8) {
        let held = self.held(stat);
        *held = held.saturating_add(delta);
    }

    pub const fn set(&mut self, stat: Stat, value: i8) {
        *self.held(stat) = value;
    }
}

record!(#[derive(Eq, Hash)] Condition { kind: ConditionKind = "type", by: Option<PlayerId> = "byPlayerId" as maybe });

record!(Card {
    key: Arc<str> = "id", name: Arc<str> = "playerName", position: Arc<str> = "positionName", number: i32 = "number",
    keywords: Vec<KeyWord> = "keywords", base: Stats = "baseStats", primary: Option<Vec<String>> = "primary" as maybe,
    secondary: Option<Vec<String>> = "secondary" as maybe, kind: Option<PlayerKind> = "playerKind" as maybe,
    cost: i32 = "cost", captain: bool = "teamCaptain" as flag, veteran: bool = "veteran" as flag,
});

record!(#[derive(Hash)] Condensed {
    team: TeamId = "teamId", stats: Stats = "stats", skills: Skills = "skills", status: Status = "status",
    conditions: Option<Vec<Condition>> = "conditions" as maybe, injuries: Vec<Injury> = "injuries",
    has_acted: bool = "hasActed", plague_ridden_used: Option<bool> = "plagueRiddenUsed" as maybe,
    at: Option<Square> = "gridPosition" as maybe, pit: Option<Square> = "sewerPit" as maybe,
});

#[derive(Clone, Debug, PartialEq)]
pub struct Player {
    pub id: PlayerId,
    pub card: Arc<Card>,
    pub rest: Arc<Record>,
    pub now: Condensed,
}

impl core::ops::Deref for Player {
    type Target = Condensed;

    fn deref(&self) -> &Condensed {
        &self.now
    }
}

impl core::ops::DerefMut for Player {
    fn deref_mut(&mut self) -> &mut Condensed {
        &mut self.now
    }
}

impl Player {
    #[must_use]
    pub fn name(&self) -> &str {
        &self.card.name
    }

    #[must_use]
    pub fn has(&self, skill: crate::skill::Skill) -> bool {
        self.now.skills.has(skill)
    }

    #[must_use]
    pub fn is(&self, status: Status) -> bool {
        self.now.status == status
    }

    #[must_use]
    pub fn has_condition(&self, kind: ConditionKind) -> bool {
        self.condition(kind).is_some()
    }

    #[must_use]
    pub fn condition(&self, kind: ConditionKind) -> Option<&Condition> {
        self.now
            .conditions
            .iter()
            .flatten()
            .find(|held| held.kind == kind)
    }

    pub fn add_condition(&mut self, kind: ConditionKind, by: Option<PlayerId>) {
        if !self.has_condition(kind) {
            self.now
                .conditions
                .get_or_insert_default()
                .push(Condition { kind, by });
        }
    }

    pub fn remove_condition(&mut self, kind: ConditionKind) {
        if let Some(held) = &mut self.now.conditions {
            held.retain(|condition| condition.kind != kind);
        }
    }

    #[must_use]
    pub fn has_tackle_zone(&self) -> bool {
        self.is(Status::Active) && !self.has_condition(ConditionKind::Distracted)
    }

    #[must_use]
    pub fn has_keyword(&self, word: KeyWord) -> bool {
        self.card.keywords.contains(&word)
    }

    #[must_use]
    pub fn is_star(&self) -> bool {
        self.card.kind == Some(PlayerKind::Star)
    }
}

impl Wire for Player {
    fn to_json(&self, names: &Names) -> Json {
        let mut record = (*self.rest).clone();
        let parts = [self.card.to_json(names), self.now.to_json(names)];
        for part in parts.iter().filter_map(Json::record) {
            record.extend(part.iter().map(|(key, value)| (key.clone(), value.clone())));
        }
        Json::Record(record)
    }

    fn from_json(json: &Json, names: &Names) -> Read<Self> {
        let id = PlayerId::from_json(json.get("id").unwrap_or(&Json::Null), names)?;
        let card = Card::from_json(json, names)?;
        let now = Condensed::from_json(json, names)?;
        let known = [card.to_json(names), now.to_json(names)];
        let mut rest = json.record().cloned().unwrap_or_default();
        rest.retain(|key, _| known.iter().all(|part| part.get(key).is_none()));
        Ok(Self {
            id,
            card: Arc::new(card),
            rest: Arc::new(rest),
            now,
        })
    }
}
