use std::{collections::BTreeSet, time::Duration};

use coach::candidates::{Candidate, DecisionPoint};
use domain::{
    commands::Command,
    engine::Engine,
    events::Event,
    game::Match,
    ids::TeamId,
    json::{Json, Record},
    reel::Said,
    rules::throw_teammate::team_mate_modes,
    state::words::{Action, TeamMateMode},
    wire::Wire as _,
};

use super::{audit::Audit, scene, study};

#[derive(Clone, Copy, Default)]
enum Mode {
    #[default]
    Match,
    Training,
    Study,
}

#[derive(Default)]
pub(super) struct Report {
    mode: Mode,
    audit: Audit,
    thinking: Vec<Duration>,
    decisions: Vec<Json>,
    steps: Vec<Json>,
    empty: Option<usize>,
}

fn option(game: &Match, candidate: &Candidate) -> String {
    let command = &candidate.command;
    if let Command::DeclareAction(declare) = command {
        let kick = declare.action == Action::ThrowTeamMate
            && game
                .find(declare.player)
                .is_some_and(|p| team_mate_modes(p).eq([TeamMateMode::Kick]));
        let suffix = declare.block_replacement.map_or("", |skill| skill.word());
        let extra = if kick { "kick" } else { suffix };
        let action = declare.action.word();
        return if extra.is_empty() {
            format!("declare:{action}")
        } else {
            format!("declare:{action}:{extra}")
        };
    }
    if let Command::ThrowTeammate(throw) = command
        && throw.mode == Some(TeamMateMode::Kick)
    {
        return "throw-teammate:kick".into();
    }
    command.word().into()
}

fn visible(event: &Event) -> bool {
    matches!(
        event,
        Event::DecisionRequested(_)
            | Event::DecisionResolved(_)
            | Event::DiceRoll(_)
            | Event::BlockDiceRolled(_)
            | Event::ArmorRolled(_)
            | Event::InjuryRolled(_)
            | Event::KoRecoveryRolled(_)
            | Event::KickoffTableRolled(_)
            | Event::BlockDiceKept(_)
            | Event::SelectPushDirection(_)
            | Event::PlayerMoved(_)
            | Event::TouchbackAwarded(_)
            | Event::FollowUpPrompt(_)
            | Event::PassAttempted(_)
            | Event::PassCompleted(_)
            | Event::PassIntercepted(_)
            | Event::BallPickup(_)
            | Event::Touchdown(_)
            | Event::TurnStarted(_)
            | Event::Turnover(_)
            | Event::PlayerCasualtyInflicted(_)
            | Event::SkillTriggered(_)
            | Event::RerollUsed(_)
            | Event::SetupConfirmed(_)
    )
}

fn event_row(game: &Match, event: &Event, mode: Mode) -> Json {
    let names = game.names();
    let mut row = Record::from([("name".into(), Json::Text(event.name().into()))]);
    if let Some(data) = event.data(&names) {
        row.insert("data".into(), data);
    }
    if let Event::SetupConfirmed(side) = event {
        let held = game
            .squad(*side)
            .filter(|p| p.at.is_some())
            .flat_map(|p| p.skills.iter().map(|one| one.skill.to_json(&names)))
            .collect();
        row.insert("held".into(), Json::List(held));
    }
    if let Event::DiceRoll(_) = event {
        let team = game
            .active
            .as_ref()
            .and_then(|active| game.find(active.player))
            .map(|p| p.team)
            .or(game.active_team);
        if let Some(id) = team {
            row.insert("active".into(), id.to_json(&names));
        }
    }
    if !matches!(mode, Mode::Match)
        && let Some(positions) = scene::positions(game, event)
    {
        row.insert("positions".into(), positions);
    }
    Json::Record(row)
}

fn events(engine: &mut Engine, mode: Mode) -> Json {
    let list = engine
        .take_shots()
        .into_iter()
        .filter_map(|shot| {
            let Said::Event(event) = shot.said else {
                return None;
            };
            (visible(&event) || matches!(mode, Mode::Study) && study::measured(&event))
                .then(|| event_row(&shot.game, &event, mode))
        })
        .collect();
    Json::List(list)
}

fn when(game: &Match) -> Record {
    let phase = game.phase.word();
    let at = game
        .sub_phase
        .map_or_else(|| phase.into(), |sub| format!("{phase}/{}", sub.word()));
    let half = if game.turn.is_half2 { 2 } else { 1 };
    let side = game
        .active_team
        .and_then(|id| game.find_team(id))
        .map_or("-", |t| t.card.key.as_ref());
    let turn = format!("H{half} T{} {side}", game.turn.number);
    Record::from([
        ("phase".into(), Json::Text(at)),
        ("turn".into(), Json::Text(turn)),
    ])
}

impl Report {
    pub(super) fn new(mode: &str, seats: usize) -> Self {
        Self {
            thinking: vec![Duration::ZERO; seats],
            mode: match mode {
                "training" => Mode::Training,
                "study" => Mode::Study,
                _ => Mode::Match,
            },
            ..Self::default()
        }
    }

    pub(super) fn thought(&mut self, side: TeamId, elapsed: Duration) {
        if let Some(time) = self.thinking.get_mut(side.place()) {
            *time += elapsed;
        }
    }

    pub(super) fn empty(&mut self, refused: usize) {
        self.empty = Some(refused);
    }

    pub(super) fn begin(&mut self, game: &Match, (point, chosen): (&DecisionPoint, &Candidate)) {
        self.close();
        let offered: BTreeSet<_> = point
            .candidates
            .iter()
            .map(|action| option(game, action))
            .collect();
        self.decisions.push(Json::Record(Record::from([
            (
                "team".into(),
                Json::Whole(i64::try_from(point.team.place()).unwrap_or_default()),
            ),
            ("label".into(), Json::Text(chosen.label.text(game))),
            ("chosen".into(), Json::Text(option(game, chosen))),
            (
                "offered".into(),
                Json::List(offered.into_iter().map(Json::Text).collect()),
            ),
        ])));
    }

    fn close(&mut self) {
        if let Some(Json::Record(row)) = self.decisions.last_mut() {
            row.insert("steps".into(), Json::List(std::mem::take(&mut self.steps)));
        }
    }

    fn add_context(&self, row: &mut Record, (before, sent, list): (&Match, Json, Json)) {
        if matches!(self.mode, Mode::Study) {
            row.insert("study".into(), study::context(before, &sent, &list));
        }
        row.insert("command".into(), sent);
        if !matches!(self.mode, Mode::Match)
            && list
                .list()
                .is_some_and(|items| items.iter().any(|e| e.get("positions").is_some()))
        {
            row.insert("scene".into(), scene::read(before));
        }
        row.insert("events".into(), list);
    }

    pub(super) fn command(
        &mut self,
        (before, engine): (&Match, &mut Engine),
        (command, refusal): (&Command, Option<&String>),
    ) {
        let mut row = when(if refusal.is_some() {
            before
        } else {
            &engine.game
        });
        let names = before.names();
        if let Some(pending) = &before.pending {
            row.insert("pending".into(), pending.to_json(&names));
        }
        let mut issues = Vec::new();
        if let Some(reason) = refusal {
            row.insert("reason".into(), Json::Text(reason.clone()));
        } else {
            for (rule, message) in self.audit.observe((before, &engine.game), command) {
                issues.push(Json::Record(Record::from([
                    ("rule".into(), Json::Text(rule.into())),
                    ("message".into(), Json::Text(message)),
                ])));
            }
        }
        row.insert("issues".into(), Json::List(issues));
        let list = events(engine, self.mode);
        self.add_context(&mut row, (before, command.to_json(&names), list));
        self.steps.push(Json::Record(row));
    }

    pub(super) fn finish(mut self, game: &Match) -> Json {
        self.close();
        let names = game.names();
        let ms = self
            .thinking
            .iter()
            .map(|spent| Json::Real(spent.as_secs_f64() * 1000.0))
            .collect();
        let mut row = Record::from([
            ("thinkingMs".into(), Json::List(ms)),
            ("final".into(), game.snapshot(&names)),
            ("stats".into(), game.stats.to_json(&names)),
            ("decisions".into(), Json::List(self.decisions)),
        ]);
        if matches!(self.mode, Mode::Study) {
            row.insert("injuries".into(), study::injuries(game));
        }
        if let Some(n) = self.empty {
            row.insert(
                "empty".into(),
                Json::Whole(i64::try_from(n).unwrap_or_default()),
            );
            let key = game
                .pending
                .as_ref()
                .map_or_else(|| game.phase.word(), |p| p.word());
            row.insert("stuck".into(), Json::Text(key.into()));
        }
        Json::Record(row)
    }
}
