use alloc::{string::String, sync::Arc, vec::Vec};

use crate::{
    ids::{PlayerId, TeamId},
    json::{Json, Record},
    wire::{Names, Read, Wire as _, record},
};

record!(TeamCard {
    key: Arc<str> = "id", name: Arc<str> = "name", roster: Arc<str> = "rosterName", rerolls: i32 = "rerolls",
    apothecary: bool = "apothecary" as filled, coaches: i32 = "coaches" as filled,
    cheerleaders: i32 = "cheerleaders" as filled, dedicated_fans: i32 = "dedicatedFans" as filled,
    advancement_mode: Option<String> = "advancementMode" as maybe, league: Option<String> = "league" as maybe,
    favoured_of: Option<String> = "favouredOf" as maybe, draft_ruleset: Option<Json> = "draftRuleset" as maybe,
    club: Option<Json> = "club" as maybe,
});

#[derive(Clone, Debug, PartialEq)]
pub struct Team {
    pub id: TeamId,
    pub card: Arc<TeamCard>,
    pub rest: Arc<Record>,
    pub players: Vec<PlayerId>,
}

impl Team {
    #[must_use]
    pub fn name(&self) -> &str {
        &self.card.name
    }

    pub fn from_json(json: &Json, id: TeamId, names: &Names) -> Read<Self> {
        let card = TeamCard::from_json(json, names)?;
        let known = card.to_json(names);
        let mut rest = json.record().cloned().unwrap_or_default();
        rest.retain(|key, _| known.get(key).is_none() && key != "players");
        Ok(Self {
            id,
            card: Arc::new(card),
            rest: Arc::new(rest),
            players: Vec::new(),
        })
    }

    #[must_use]
    pub fn to_json(&self, players: Vec<Json>, names: &Names) -> Json {
        let mut record = (*self.rest).clone();
        if let Some(card) = self.card.to_json(names).record() {
            record.extend(card.iter().map(|(key, value)| (key.clone(), value.clone())));
        }
        record.insert("players".into(), Json::List(players));
        Json::Record(record)
    }
}
