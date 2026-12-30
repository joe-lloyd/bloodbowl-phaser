use std::{
    path::{Path, PathBuf},
    process::ExitCode,
};

use boundary::{Decision, Step, canonical, fnv1a, library, read_recording};
use coach::candidates::{Candidate, enumerate_decision};
use domain::{
    commands::Command,
    engine::{Engine, Reply},
    game::Match,
    ids::TeamId,
    json::{Json, Record},
    restore::{Rulebook, restore},
    service::CALLS,
    state::words::SubPhase,
    wire::Wire as _,
};

use crate::replay::{differences, say};

fn commands_json(m: &Match, candidate: &Candidate) -> Json {
    let names = m.names();
    Json::List(
        candidate
            .commands()
            .map(|command| command.to_json(&names))
            .collect(),
    )
}

fn candidate_json(m: &Match, candidate: &Candidate) -> Json {
    Json::Record(Record::from([
        (
            "kind".to_owned(),
            Json::Text(candidate.kind.word().to_owned()),
        ),
        ("commands".to_owned(), commands_json(m, candidate)),
        ("label".to_owned(), Json::Text(candidate.label.text(m))),
    ]))
}

struct Offered {
    team: TeamId,
    candidates: Vec<Json>,
}

#[derive(Default)]
struct Watch {
    kicking_team: Option<TeamId>,
    offered: Option<Offered>,
    chosen: Option<Json>,
    commands_left: usize,
    refused: Vec<Json>,
    decisions: usize,
}

fn commands_of(candidate: &Json) -> Json {
    candidate.get("commands").cloned().unwrap_or(Json::Null)
}

impl Watch {
    fn offer(&mut self, m: &Match) {
        if m.teams.len() == 2 && m.sub_phase == Some(SubPhase::SetupKicking) {
            self.kicking_team = m.active_team;
        }
        let point = enumerate_decision(m, self.kicking_team);
        let mut candidates: Vec<Json> = point
            .candidates
            .iter()
            .map(|candidate| candidate_json(m, candidate))
            .collect();
        candidates.retain(|candidate| !self.refused.contains(&commands_of(candidate)));
        self.offered = Some(Offered {
            team: point.team,
            candidates,
        });
    }

    fn decide(&mut self, m: &Match, decision: &Decision) -> Result<(), String> {
        let Some(Offered { team, candidates }) = &self.offered else {
            return Err("nothing was offered".to_owned());
        };
        self.chosen = candidates.get(decision.index).map(commands_of);
        self.commands_left = self
            .chosen
            .as_ref()
            .and_then(Json::list)
            .map_or(0, <[Json]>::len);
        self.decisions += 1;
        let team = m
            .find_team(*team)
            .map_or_default(|team| team.card.key.to_string());
        let found = Json::List(candidates.clone());
        if team == decision.team && fnv1a(&canonical(&found)) == decision.sum {
            return Ok(());
        }
        let counts = format!(
            "wanted {} for {}, found {} for {team}",
            decision.count,
            decision.team,
            candidates.len()
        );
        Err(format!(
            "{counts}\n{}",
            differences("candidates", decision.candidates.as_ref(), &found)
        ))
    }

    fn after(&mut self, command: &Command, reply: &Reply) {
        if self.commands_left == 0 {
            return;
        }
        self.commands_left -= 1;
        if reply.refusal.is_some() {
            self.commands_left = 0;
            self.refused.extend(self.chosen.take());
            return;
        }
        if matches!(command, Command::KickBall(_)) {
            self.kicking_team = self.offered.as_ref().map(|offered| offered.team);
        }
        self.refused.clear();
    }

    fn step(&mut self, engine: &mut Engine, step: &Step) -> Result<(), String> {
        if self.commands_left == 0 && self.offered.is_none() {
            self.offer(&engine.game);
        }
        if let Some(decision) = &step.decision {
            self.decide(&engine.game, decision)?;
        }
        let command = Command::from_json(&step.command, &engine.game.names())?;
        let reply = engine.execute(&command);
        let was_decided = self.commands_left > 0;
        self.after(&command, &reply);
        if was_decided && self.commands_left == 0 {
            self.offered = None;
        }
        if fnv1a(&canonical(&engine.game.whole_state())) == step.state_sum {
            return Ok(());
        }
        Err(format!(
            "the engine differs after {}",
            canonical(&step.command)
        ))
    }
}

fn compare(file: &Path) -> Result<usize, String> {
    let recording = read_recording(file)?;
    let game = restore(
        &recording.save,
        Rulebook {
            calls: &CALLS,
            library: library(),
        },
    )?;
    let mut engine = Engine::new(game);
    let mut watch = Watch::default();
    for (place, step) in recording.steps.iter().enumerate() {
        let told = |what| format!("command {} of {}: {what}", place + 1, recording.steps.len());
        watch.step(&mut engine, step).map_err(told)?;
    }
    Ok(watch.decisions)
}

fn report(file: &Path) -> bool {
    let name = file
        .file_stem()
        .map_or_default(|name| name.to_string_lossy().into_owned());
    match compare(file) {
        Ok(decisions) => {
            say(&format!("same {name}: {decisions} decisions"));
            decisions > 0
        }
        Err(what) => {
            say(&format!("DIFFERENT {name}: {what}"));
            false
        }
    }
}

pub(crate) fn compare_all(files: &[PathBuf]) -> ExitCode {
    let same = files.iter().filter(|file| report(file)).count();
    say(&format!(
        "{same} of {} matches offer the same candidates",
        files.len()
    ));
    if same == files.len() {
        ExitCode::SUCCESS
    } else {
        ExitCode::FAILURE
    }
}
