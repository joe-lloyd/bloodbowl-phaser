use std::{
    collections::{BTreeMap, BTreeSet},
    path::PathBuf,
    process::ExitCode,
};

use boundary::{Step, read_recording, replay};
use domain::{
    commands::Command,
    engine::{Engine, Reply},
    events::{CasualtyCause, Event},
    game::Match,
    json::Json,
    skill::Skill,
    state::{
        inducements::{Inducement, Measure, PotionEffect, Prayer, Souvenir},
        kick::KickoffEvent,
        questions::{BitePurpose, CasualtyGrade, ChoiceKind, Pending, RerollSource, RollKind},
        words::{Action, ConditionKind, DriveCondition, Ending, Injury, MatchType, Venue, Weather},
    },
    wire::{Names, Wire},
};

use crate::replay::say;

type Words = BTreeSet<String>;

fn words<T: Copy>(all: &[T], word: fn(T) -> &'static str) -> Words {
    all.iter().map(|&one| word(one).to_owned()).collect()
}

fn known() -> BTreeMap<&'static str, Words> {
    let texts = |all: &[&'static str]| all.iter().map(|&text| text.to_owned()).collect::<Words>();
    BTreeMap::from([
        ("command", texts(Command::WORDS)),
        ("event", texts(Event::NAMES)),
        ("question", texts(Pending::WORDS)),
        ("skill", words(Skill::ALL, Skill::word)),
        ("action", words(Action::ALL, Action::word)),
        (
            "kick-off event",
            words(KickoffEvent::ALL, KickoffEvent::word),
        ),
        ("weather", words(Weather::ALL, Weather::word)),
        ("venue", words(Venue::ALL, Venue::word)),
        ("format", words(MatchType::ALL, MatchType::word)),
        ("inducement used", words(Inducement::ALL, Inducement::word)),
        ("prayer", words(Prayer::ALL, Prayer::word)),
        ("measure used", words(Measure::ALL, Measure::word)),
        ("souvenir", words(Souvenir::ALL, Souvenir::word)),
        ("potion", words(PotionEffect::ALL, PotionEffect::word)),
        ("condition", words(ConditionKind::ALL, ConditionKind::word)),
        (
            "drive condition",
            words(DriveCondition::ALL, DriveCondition::word),
        ),
        ("lasting injury", words(Injury::ALL, Injury::word)),
        (
            "casualty grade",
            words(CasualtyGrade::ALL, CasualtyGrade::word),
        ),
        (
            "casualty cause",
            words(CasualtyCause::ALL, CasualtyCause::word),
        ),
        ("choice", words(ChoiceKind::ALL, ChoiceKind::word)),
        ("re-roll kind", words(RollKind::ALL, RollKind::word)),
        (
            "re-roll source",
            words(RerollSource::ALL, RerollSource::word),
        ),
        ("bite", words(BitePurpose::ALL, BitePurpose::word)),
        ("ending", words(Ending::ALL, Ending::word)),
    ])
}

#[derive(Default)]
struct Seen(BTreeMap<&'static str, BTreeMap<String, usize>>);

impl Seen {
    fn note(&mut self, group: &'static str, word: impl Into<String>) {
        let count = self
            .0
            .entry(group)
            .or_default()
            .entry(word.into())
            .or_default();
        *count = count.saturating_add(1);
    }

    fn note_text(&mut self, group: &'static str, json: Option<&Json>) {
        if let Some(word) = json.and_then(Json::text) {
            self.note(group, word);
        }
    }

    fn note_event(&mut self, event: &Event, names: &Names) {
        self.note("event", event.name());
        let data = event.data(names);
        let at = |key: &str| data.as_ref().and_then(|data| data.get(key));
        self.note_text("skill", at("skill"));
        self.note_text("re-roll kind", at("rollKind"));
        self.note_text("re-roll source", at("source"));
        self.note_text("choice", at("kind"));
        self.note_text("bite", at("purpose"));
        self.note_text("casualty cause", at("cause"));
        if let Event::KickoffResult(result) = event {
            self.note("kick-off event", result.event.word());
        }
    }

    fn note_players(&mut self, game: &Match) {
        for player in game.everyone() {
            for condition in player.conditions.iter().flatten() {
                self.note("condition", condition.kind.word());
            }
            for injury in &player.injuries {
                self.note("lasting injury", injury.word());
            }
        }
    }

    fn note_inducements(&mut self, game: &Match) {
        let held = game.inducements.iter().flat_map(|held| &held.inventory);
        for entry in held.filter(|entry| entry.remaining < entry.quantity) {
            self.note("inducement used", entry.inducement.word());
        }
        let Some(held) = &game.match_inducements else {
            return;
        };
        for prayer in held.prayers.iter().flat_map(|(_, prayers)| prayers) {
            self.note("prayer", prayer.word());
        }
        for entry in held
            .measures
            .iter()
            .flat_map(|(_, entries)| entries)
            .filter(|entry| entry.used)
        {
            self.note("measure used", entry.measure.word());
        }
        if let Some(variant) = &held.variant {
            for souvenir in &variant.souvenirs {
                self.note("souvenir", souvenir.souvenir.word());
            }
            for potion in &variant.effects {
                self.note("potion", potion.effect.word());
            }
        }
    }

    fn note_match(&mut self, game: &Match) {
        self.note("weather", game.weather.word());
        self.note("format", game.format.game_type.word());
        self.note("venue", game.format.venue.word());
        if let Some(action) = game.active.as_ref().and_then(|active| active.action) {
            self.note("action", action.word());
        }
        for condition in game
            .drive_effects
            .iter()
            .filter_map(|effects| effects.conditions.as_ref())
            .flatten()
        {
            self.note("drive condition", condition.word());
        }
        if let Some(result) = &game.result {
            self.note("ending", result.reason.word());
        }
        if let Some(event) = game.kick.as_ref().and_then(|kick| kick.resolution.as_ref()) {
            self.note("kick-off event", event.event.word());
        }
        self.note_players(game);
        self.note_inducements(game);
    }

    fn note_step(&mut self, engine: &Engine, step: &Step, reply: &Reply) {
        match (&reply.refusal, &step.deed) {
            (Some(reason), _) => self.note("refusal", reason.clone()),
            (None, Some(deed)) => self.note("deed", deed.clone()),
            (None, None) => self.note_text("command", step.command.get("type")),
        }
        let names = engine.game.names();
        for event in &reply.events {
            self.note_event(event, &names);
        }
        if let Some(pending) = &engine.game.pending {
            self.note("question", pending.word());
            let asked = pending.to_json(&names);
            self.note_text(
                "casualty grade",
                asked.get("casualtyRoll").and_then(|roll| roll.get("grade")),
            );
        }
        self.note_match(&engine.game);
    }
}

fn told(group: &str, seen: &BTreeMap<String, usize>, known: Option<&Words>) {
    let counted: Vec<String> = seen
        .iter()
        .map(|(word, count)| format!("{word} {count}"))
        .collect();
    let never: Vec<&str> = known
        .into_iter()
        .flatten()
        .filter(|word| !seen.contains_key(*word))
        .map(String::as_str)
        .collect();
    say(&format!(
        "{group}: seen {}\n  {}\n  never: {}",
        counted.len(),
        counted.join(", "),
        never.join(", ")
    ));
}

pub(crate) fn report(files: &[PathBuf]) -> ExitCode {
    let mut seen = Seen::default();
    let mut is_same = true;
    for file in files {
        let outcome = read_recording(file).and_then(|recording| {
            replay(&recording, |engine, step, reply| {
                seen.note_step(engine, step, reply);
            })
            .map_err(|difference| format!("command {}: {}", difference.step, difference.what))
        });
        if let Err(problem) = outcome {
            say(&format!("DIFFERENT {}: {problem}", file.display()));
            is_same = false;
        }
    }
    let known = known();
    let nothing = BTreeMap::new();
    let groups: BTreeSet<&&str> = known.keys().chain(seen.0.keys()).collect();
    for &&group in &groups {
        told(
            group,
            seen.0.get(group).unwrap_or(&nothing),
            known.get(group),
        );
    }
    if is_same {
        ExitCode::SUCCESS
    } else {
        ExitCode::FAILURE
    }
}
