use alloc::vec::Vec;

use crate::{
    json::{Json, Record},
    skill::{Known, Skill, Skills},
    wire::{Names, Read, Wire, wire_words},
};

wire_words!(Skill);

impl Wire for Known {
    fn to_json(&self, names: &Names) -> Json {
        let mut record = names
            .book
            .entry(self.skill)
            .cloned()
            .unwrap_or_else(Record::new);
        record.insert("type".into(), self.skill.to_json(names));
        if let Some(parameter) = &self.parameter {
            record.insert("parameter".into(), parameter.clone());
        }
        if self.granted {
            record.insert("scenarioGranted".into(), Json::Flag(true));
        }
        Json::Record(record)
    }

    fn from_json(json: &Json, names: &Names) -> Read<Self> {
        let word = json.get("type").unwrap_or(json);
        Ok(Self {
            skill: Skill::from_json(word, names)?,
            parameter: json.get("parameter").cloned(),
            granted: json.get("scenarioGranted") == Some(&Json::Flag(true)),
        })
    }
}

impl Wire for Skills {
    fn to_json(&self, names: &Names) -> Json {
        Json::List(self.iter().map(|known| known.to_json(names)).collect())
    }

    fn from_json(json: &Json, names: &Names) -> Read<Self> {
        Vec::<Known>::from_json(json, names).map(|list| list.into_iter().collect())
    }
}
