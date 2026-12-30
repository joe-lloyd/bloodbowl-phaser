use std::sync::{Arc, OnceLock};

use domain::{
    game::Library,
    json::{Json, Record},
    skill::{Skill, SkillBook},
};

use crate::text::parse;

const ROSTERS: &str = include_str!("../../../data/rosters.json");
const SKILLS: &str = include_str!("../../../data/skills.json");

fn records(text: &str) -> Record {
    parse(text)
        .ok()
        .and_then(|json| json.record().cloned())
        .unwrap_or_default()
}

fn entry(skill: Skill, json: &Json) -> Record {
    ["category", "description"]
        .into_iter()
        .filter_map(|key| json.get(key).map(|value| (key.to_owned(), value.clone())))
        .chain([("type".to_owned(), Json::Text(skill.word().to_owned()))])
        .collect()
}

fn load() -> Library {
    let skills = records(SKILLS);
    let entries = Skill::ALL
        .iter()
        .filter_map(|&skill| {
            skills
                .get(skill.word())
                .map(|json| (skill, entry(skill, json)))
        })
        .collect();
    Library {
        book: Arc::new(SkillBook::new(entries)),
        rosters: records(ROSTERS),
    }
}

pub fn library() -> Arc<Library> {
    static LIBRARY: OnceLock<Arc<Library>> = OnceLock::new();
    Arc::clone(LIBRARY.get_or_init(|| Arc::new(load())))
}
