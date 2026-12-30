#![allow(clippy::all, clippy::pedantic)]
use std::{collections::BTreeMap, process::Command as Shell, rc::Rc, time::Instant};

use boundary::{canonical, fnv1a, library, parse};
use coach::{
    activations::{Activation, ActivationsArgs, Intent, activations, aims_at},
    available::ListedActions,
    board::{Board, read_board},
    candidates::{Candidate, CandidateKind, DecisionPoint, enumerate_decision},
    coach_choice::CoachChoice,
    decision_candidates::decision_candidates,
    decisions::{DecideArgs, decide},
    desk::Desk,
    heuristic::heuristic_coach,
    kickoff_choices::{KickoffMove, PickArgs, TurnArgs, kick_choice, kickoff_move, kickoff_pick},
    random::random_coach,
    razzle_choices::{RazzleArgs, RazzlePick, best_razzle, razzle_index},
    replacement_activations::declared_replacement,
    rng::CoachRng,
    setup_choice::setup_choice,
    weights::{DEFAULT_WEIGHTS, Weights, game_type_weights},
};
use domain::{
    commands::{Command, KickBall},
    engine::Engine,
    game::Match,
    ids::TeamId,
    json::Json,
    kickoff::kick_record::kickoff_turn_of,
    restore::{Rulebook, restore},
    rules::awaiting_declaration::awaiting_declaration,
    service::CALLS,
    square::Square,
    state::{
        kick::KickoffPlay,
        questions::Pending,
        words::{Phase, Status, SubPhase},
    },
    wire::Wire as _,
};

fn listed(candidates: &[Candidate]) -> ListedActions {
    let mut out = ListedActions::default();
    for c in candidates {
        if let Command::DeclareAction(d) = &c.command {
            out.add(d.player, d.action);
        }
    }
    out
}

fn declaration_index(candidates: &[Candidate], plan: &Activation) -> Option<usize> {
    candidates.iter().position(|c| {
        let Command::DeclareAction(d) = &c.command else { return false };
        d.block_replacement == declared_replacement(plan)
            && d.player == plan.player.id
            && d.action == plan.action
            && aims_at(d.against, plan)
    })
}

fn next_step(candidates: &[Candidate], plan: &Activation) -> Option<usize> {
    let id = plan.player.id;
    let find = |test: &dyn Fn(&Command) -> bool| candidates.iter().position(|c| test(&c.command));
    if let Some(next) = plan.intent.route().and_then(|r| r.first_step()) {
        return find(&|c| match c {
            Command::Move(m) => m.player == id && m.path.len() == 1 && Square::of(m.path[0].x, m.path[0].y) == next,
            Command::Jump(j) => j.player == id && Square::of(j.x, j.y) == next,
            _ => false,
        });
    }
    let up = || find(&|c| matches!(c, Command::StandUp(s) if s.player == id));
    if let Some(target) = plan.intent.target() {
        if plan.player.is(Status::Prone) {
            if let Some(up) = up() {
                return Some(up);
            }
        }
        return find(&|c| matches!(c, Command::Block(b) if b.attacker == id && b.defender == target.id));
    }
    if matches!(plan.intent, Intent::StandUp) { up() } else { None }
}

fn at(index: usize) -> CoachChoice {
    CoachChoice { index, ..CoachChoice::default() }
}

fn end_index(candidates: &[Candidate], kind: CandidateKind) -> Option<CoachChoice> {
    candidates.iter().position(|c| c.kind == kind).map(at)
}

fn kickoff(board: &Board, w: &Rc<Weights>, candidates: &[Candidate]) -> Option<CoachChoice> {
    let Some(turn) = kickoff_turn_of(board.game) else {
        return kick_choice(board, candidates, w);
    };
    let available = listed(candidates);
    let acting = candidates.iter().any(|c| c.kind == CandidateKind::EndActivation);
    match kickoff_move(TurnArgs { board, w, turn, candidates, available: &available }) {
        KickoffMove::Choice(choice) => return Some(choice),
        KickoffMove::Plan { plan, note } => {
            let index = if acting { next_step(candidates, &plan) } else { declaration_index(candidates, &plan) };
            if let Some(index) = index {
                return Some(CoachChoice { index, note: Some(note), ..CoachChoice::default() });
            }
        }
        KickoffMove::Done => {}
    }
    end_index(candidates, if acting { CandidateKind::EndActivation } else { CandidateKind::EndTurn })
}

fn kind_of(m: &Match, point: &DecisionPoint) -> Option<String> {
    if let Some(pending) = &m.pending {
        return Some(match pending {
            Pending::Reaction(r) => format!("reaction/{}", r.skill),
            Pending::Inducement(i) => format!("inducement/{}", i.kind),
            Pending::KickoffEvent(k) => format!("kickoff-event/{}", k.event),
            Pending::Reroll(r) => format!("reroll/{}", r.roll_kind),
            Pending::BlockDice(b) => format!(
                "block-dice{}{}{}",
                if b.stage.is_some_and(|s| s.word() == "attacker-reroll") { "/attacker-reroll" } else { "" },
                if b.pro == Some(true) { "/pro" } else { "" },
                if b.brawler == Some(true) { "/brawler" } else { "" }
            ),
            Pending::PushDirection(p) => format!("push/{:?}", p.after_push),
            Pending::FollowUp(_) => "follow-up".into(),
            Pending::Touchback(_) => "touchback".into(),
            Pending::Bite(_) => "bite".into(),
            Pending::Interception(_) => "interception".into(),
            Pending::Apothecary(_) => "apothecary".into(),
            Pending::FoulAssists(_) => "foul-assists".into(),
            Pending::ReserveMove(_) => "reserve-move".into(),
            Pending::CrossAssist(_) => "cross-assist".into(),
        });
    }
    match point.phase {
        Phase::Setup => Some("setup".into()),
        Phase::Kickoff => Some(match kickoff_turn_of(m) {
            None => "kick".into(),
            Some(turn) => match turn.play {
                KickoffPlay::OneSquare(_) => format!("kickoff-turn/one-square/{}", turn.event),
                KickoffPlay::Actions(_) => format!("kickoff-turn/actions/{}", turn.event),
            },
        }),
        Phase::Play => None,
        _ => Some("other".into()),
    }
}

#[derive(Default)]
struct Tally {
    same: usize,
    different: usize,
    note: usize,
    draws: usize,
    micros: u128,
    first: Option<String>,
}

struct Watch {
    kicking_team: Option<TeamId>,
    deciding_team: Option<TeamId>,
    chosen: Option<Json>,
    refused: Vec<Json>,
    planned: Option<Activation>,
    desk: Rc<Desk>,
    label: String,
    seed: u32,
    owed: Option<(String, CoachRng)>,
}

fn commands_json(m: &Match, candidate: &Candidate) -> Json {
    let names = m.names();
    Json::List(candidate.commands().map(|c| c.to_json(&names)).collect())
}

fn skipped(seed: u32, drawn: usize) -> CoachRng {
    let mut rng = CoachRng::new(seed);
    for _ in 0..drawn {
        rng.draw();
    }
    rng
}

fn whole(json: &Json, key: &str) -> usize {
    match json.get(key) {
        Some(Json::Whole(n)) => usize::try_from(*n).unwrap(),
        _ => panic!("no {key}"),
    }
}

impl Watch {
    fn planner(&mut self, m: &Match, point: &DecisionPoint, rng: &mut CoachRng) -> CoachChoice {
        let kind = m.format.game_type;
        let w = Rc::new(DEFAULT_WEIGHTS.with(game_type_weights(kind)));
        let board = Rc::new(read_board(m, point.team, &self.desk));
        let found = if let Some(pending) = &m.pending {
            if let Pending::KickoffEvent(pending) = pending {
                Some(kickoff_pick(PickArgs { board: &board, w: &w, pending }, &point.candidates))
            } else {
                decide(DecideArgs {
                    board: &board,
                    w: &w,
                    pending,
                    candidates: &point.candidates,
                    skill_plans: true,
                    planned: self.planned.as_ref(),
                })
                .map(at)
            }
        } else if point.phase == Phase::Setup {
            setup_choice(m, point, rng)
        } else {
            kickoff(&board, &w, &point.candidates)
        };
        found.unwrap_or_else(|| heuristic_coach(m, point, rng))
    }

    fn declare(&mut self, m: &Match, point: &DecisionPoint) -> Option<(usize, bool)> {
        self.planned = None;
        let w = Rc::new(DEFAULT_WEIGHTS.with(game_type_weights(m.format.game_type)));
        let board = Rc::new(read_board(m, point.team, &self.desk));
        let plans = activations(&ActivationsArgs {
            board: Rc::clone(&board),
            w: Rc::clone(&w),
            available: listed(&point.candidates).into(),
            skill_plans: true,
        });
        for plan in plans {
            if let Some(index) = declaration_index(&point.candidates, &plan) {
                let args = RazzleArgs { board: &board, w: &w, candidates: &point.candidates };
                let razzled = razzle_index(args, RazzlePick { activation: &plan, index });
                self.planned = Some(plan);
                return Some((razzled, razzled != index));
            }
        }
        let end = |c: &Candidate| matches!(c.kind, CandidateKind::EndTurn | CandidateKind::EndActivation);
        point.candidates.iter().position(end).map(|i| (i, false))
    }

    fn decide(&mut self, m: &Match, d: &Json, tallies: &mut BTreeMap<String, Tally>) {
        if m.sub_phase == Some(SubPhase::SetupKicking) {
            self.kicking_team = m.active_team;
        }
        let mut point = enumerate_decision(m, self.kicking_team);
        let refused = &self.refused;
        point.candidates.retain(|c| !refused.contains(&commands_json(m, c)));
        let wanted = whole(d, "index");
        self.chosen = point.candidates.get(wanted).map(|c| commands_json(m, c));
        self.deciding_team = Some(point.team);
        if point.candidates.len() != whole(d, "count") {
            tallies.entry(format!("zz candidate count {}", self.label.split("-7").next().unwrap())).or_default().different += 1;
            self.owed = None;
            return;
        }
        if let Some(sum) = d.get("sum").and_then(Json::text).filter(|_| self.label.contains("clumsy")) {
            let one = |c: &Candidate| {
                Json::Record(domain::json::Record::from([
                    ("kind".to_owned(), Json::Text(c.kind.word().to_owned())),
                    ("commands".to_owned(), commands_json(m, c)),
                    ("label".to_owned(), Json::Text(c.label.text(m))),
                ]))
            };
            let found = Json::List(point.candidates.iter().map(one).collect());
            if fnv1a(&canonical(&found)) != sum {
                tallies.entry("zz stale after a spoiled command".to_owned()).or_default().same += 1;
                self.owed = None;
                return;
            }
        }
        let mut rng = skipped(self.seed, whole(d, "drawn"));
        if let Some((kind, after)) = self.owed.take() {
            if after != rng {
                tallies.entry(kind).or_default().draws += 1;
            }
        }
        let simple = self.label.starts_with("random") || self.label.starts_with("heuristic")
            || self.label.starts_with("clumsy-random") || self.label.starts_with("deathbowl-random") || self.label.starts_with("deathbowl-clumsy");
        let start = Instant::now();
        let (kind, choice) = if simple {
            let is_random = !self.label.starts_with("heuristic");
            let choice = if is_random { random_coach(&point, &mut rng) } else { heuristic_coach(m, &point, &mut rng) };
            (format!("{}/{}", if is_random { "random" } else { "heuristic" }, kind_of(m, &point).map_or_else(|| "play".to_owned(), |k| k.split('/').next().unwrap().to_owned())), choice)
        } else if let Some(kind) = kind_of(m, &point) {
            (kind, self.planner(m, &point, &mut rng))
        } else {
            let active = m.active.as_ref().filter(|a| !awaiting_declaration(m, a.player) && a.action.is_some());
            if active.and_then(|a| m.find(a.player)).is_some_and(|p| p.team == point.team) {
                return;
            }
            let Some((index, is_razzled)) = self.declare(m, &point) else { return };
            let has_razzle = point.candidates.iter().any(|c| matches!(&c.command, Command::DeclareAction(d) if d.razzle_dazzle == Some(true)));
            let kind = if has_razzle { "zz declare with razzle" } else { "zz declare" };
            if index != wanted {
                self.planned = None;
            }
            let _ = is_razzled;
            (kind.to_owned(), at(index))
        };
        let kind = if self.label.starts_with("hard") { format!("zz hard {kind}") } else { kind };
        let took = start.elapsed().as_micros();
        let group = ["clumsy", "deathbowl", "seats", "skilled", "random", "heuristic", "hard"]
            .into_iter()
            .find(|name| self.label.starts_with(name))
            .unwrap_or("330");
        let kind = if kind.starts_with("zz") { format!("{kind} {group}") } else { format!("{group} {kind}") };
        if !kind.starts_with("zz") {
            self.owed = Some((kind.clone(), rng));
        }
        let tally = tallies.entry(kind.clone()).or_default();
        tally.micros += took;
        if choice.index != wanted && !self.label.starts_with("hard") {
            println!("DIFF {} {kind} wanted {wanted} found {} {}", self.label, choice.index, canonical(d));
        }
        if choice.index != wanted {
            tally.different += 1;
            if tally.first.is_none() {
                let say = |i: usize| point.candidates.get(i).map_or("none".to_owned(), |c| c.label.text(m));
                let pending = m.pending.as_ref().map_or(String::new(), |p| canonical(&p.to_json(&m.names())));
                tally.first = Some(format!(
                    "{} team {:?} wanted {wanted} {} note {} found {} {} {:?}\n      {}",
                    self.label, point.team, say(wanted), d.get("note").map_or(String::new(), canonical), choice.index, say(choice.index), choice.note,
                    pending.chars().take(600).collect::<String>()
                ));
            }
            return;
        }
        tally.same += 1;
        let note = d.get("note").and_then(Json::text);
        if !kind.starts_with("zz") && note != choice.note.as_deref() {
            tally.note += 1;
            if tally.first.is_none() {
                tally.first = Some(format!("{} NOTE wanted {note:?} found {:?}", self.label, choice.note));
            }
        }
    }
}

const EXTRA: [(&str, f64); 8] = [
    ("turnoverRerolls", 6.0),
    ("turnoverCarrier", 7.0),
    ("turnoverBehind", 8.0),
    ("hitClock", 0.5),
    ("flank", 3.0),
    ("lane", 4.0),
    ("point", 30.0),
    ("kickWide", 1.0),
];

fn probe_kind(pending: &Pending) -> String {
    let odds = match pending {
        Pending::Reaction(r) => format!("reaction/{}", r.skill),
        Pending::Inducement(i) => format!("inducement/{}", i.kind),
        Pending::BlockDice(b) => format!("block-dice/{:?}", b.stage),
        Pending::PushDirection(p) => format!("push/{:?}", p.after_push),
        Pending::Reroll(r) => format!("reroll/{}", r.roll_kind),
        _ => format!("{pending:?}").split('(').next().unwrap().to_owned(),
    };
    format!("probe {odds}")
}

fn told(tallies: &mut BTreeMap<String, Tally>, kind: String, (same, micros): (bool, u128), say: impl FnOnce() -> String) {
    let tally = tallies.entry(kind).or_default();
    tally.micros += micros;
    if same {
        tally.same += 1;
        return;
    }
    tally.different += 1;
    if tally.first.is_none() {
        tally.first = Some(say());
    }
}

impl Watch {
    fn probe(&mut self, m: &Match, p: &Json, tallies: &mut BTreeMap<String, Tally>) {
        let us = p.get("us").and_then(Json::text).unwrap();
        let us = m.teams.iter().find(|t| &*t.card.key == us).unwrap().id;
        let is_odd = p.get("odd") == Some(&Json::Flag(true));
        let typed = DEFAULT_WEIGHTS.with(game_type_weights(m.format.game_type));
        let w = Rc::new(if is_odd { typed.with(&EXTRA) } else { typed });
        let names = m.names();
        for asked in p.get("asked").and_then(Json::list).unwrap() {
            let json = asked.get("pending").unwrap();
            let pending = Pending::from_json(json, &names).unwrap();
            let candidates = decision_candidates(m, &pending);
            assert_eq!(candidates.len(), whole(asked, "count"), "{}", canonical(json));
            let want = match asked.get("want").unwrap() {
                Json::Null => None,
                Json::Whole(n) => usize::try_from(*n).ok(),
                other => {
                    told(tallies, format!("{} threw", probe_kind(&pending)), (true, 0), String::new);
                    let _ = other;
                    continue;
                }
            };
            let start = Instant::now();
            let board = Rc::new(read_board(m, us, &self.desk));
            let found = decide(DecideArgs {
                board: &board,
                w: &w,
                pending: &pending,
                candidates: &candidates,
                skill_plans: p.get("skills") == Some(&Json::Flag(true)),
                planned: None,
            });
            let took = start.elapsed().as_micros();
            told(tallies, probe_kind(&pending), (want == found, took), || {
                format!("{} odd {is_odd} wanted {want:?} found {found:?} {}", self.label, canonical(json))
            });
        }
        let layout = m.format.layout;
        let kicker = m.squad(us).next().unwrap().id;
        let mut kicks = Vec::new();
        for x in 0..i32::from(layout.cols) {
            for y in 0..i32::from(layout.rows) {
                let command = Command::KickBall(KickBall { player: kicker, x, y });
                kicks.push(Candidate::of(CandidateKind::Kickoff, command, coach::candidates::Label::Plain("")));
            }
        }
        let found = kick_choice(&read_board(m, us, &self.desk), &kicks, &w).map(|c| c.index);
        let want = whole(p, "kick");
        told(tallies, "probe kick".into(), (found == Some(want), 0), || format!("{} {want} {found:?}", self.label));
        let Some(want) = p.get("razzle").and_then(Json::text) else { return };
        let point = enumerate_decision(m, None);
        let board = Rc::new(read_board(m, point.team, &self.desk));
        let available = listed(&point.candidates).into();
        let plans = activations(&ActivationsArgs { board: Rc::clone(&board), w: Rc::clone(&w), available, skill_plans: true });
        let picks: Vec<RazzlePick> = plans
            .iter()
            .filter_map(|plan| Some(RazzlePick { activation: plan, index: declaration_index(&point.candidates, plan)? }))
            .take(6)
            .collect();
        let args = RazzleArgs { board: &board, w: &w, candidates: &point.candidates };
        let found = best_razzle(args, &picks).map_or("none".to_owned(), |best| {
            let place = picks.iter().position(|p| std::ptr::eq(p.activation, best.activation)).unwrap();
            format!("{} {place} {:.12}", best.index, best.cost)
        });
        told(tallies, "probe best-razzle".into(), (found == want, 0), || format!("{} wanted {want} found {found}", self.label));
    }
}

fn run(file: &str, tallies: &mut BTreeMap<String, Tally>) -> Result<(), String> {
    let text = Shell::new("gzip").args(["-dc", file]).output().map_err(|e| e.to_string())?.stdout;
    let text = String::from_utf8(text).map_err(|e| e.to_string())?;
    let mut lines = text.lines();
    let first = parse(lines.next().ok_or("empty")?)?;
    let game = restore(first.get("save").ok_or("no save")?, Rulebook { calls: &CALLS, library: library() })?;
    let mut engine = Engine::new(game);
    let label = file.rsplit('/').next().unwrap().trim_end_matches(".jsonl.gz").to_owned();
    let seed: u32 = label.rsplit('-').next().unwrap().parse().unwrap();
    let mut watch = Watch {
        kicking_team: None, deciding_team: None, chosen: None, refused: Vec::new(), planned: None,
        desk: Rc::new(Desk::default()), label, seed, owed: None,
    };
    for line in lines {
        let json = parse(line)?;
        if let Some(d) = json.get("d") {
            watch.decide(&engine.game, d, tallies);
            if let Some(sum) = d.get("s").and_then(Json::text) {
                if fnv1a(&canonical(&engine.game.whole_state())) != sum {
                    return Err(format!("the engine differs before {line:.200}"));
                }
            }
        }
        if let Some(p) = json.get("p") {
            watch.probe(&engine.game, p, tallies);
        }
        let command = Command::from_json(json.get("c").unwrap(), &engine.game.names())?;
        let reply = engine.execute(&command);
        if reply.refusal.is_some() {
            watch.refused.extend(watch.chosen.take());
        } else {
            if matches!(command, Command::KickBall(_)) {
                watch.kicking_team = watch.deciding_team;
            }
            watch.refused.clear();
        }
    }
    Ok(())
}

fn main() {
    let mut tallies = BTreeMap::new();
    let mut count = 0;
    let folder = std::env::args().nth(1).unwrap();
    let only = std::env::args().nth(2).unwrap_or_default();
    let mut files: Vec<String> = std::fs::read_dir(&folder)
        .unwrap()
        .map(|entry| entry.unwrap().path().to_string_lossy().into_owned())
        .filter(|name| name.ends_with(".gz") && name.contains(&only))
        .collect();
    files.sort();
    for file in files {
        match run(&file, &mut tallies) {
            Ok(()) => count += 1,
            Err(why) => println!("BROKEN {file}: {why}"),
        }
    }
    println!("{count} matches");
    let mut total = [0, 0, 0, 0];
    for (kind, t) in &tallies {
        let each = t.micros / (t.same + t.different).max(1) as u128;
        println!("{kind}: same {} different {} notes {} draws {} mean {each} us", t.same, t.different, t.note, t.draws);
        if let Some(first) = &t.first {
            println!("    {first}");
        }
        if !kind.starts_with("zz") {
            total[0] += t.same;
            total[1] += t.different;
            total[2] += t.note;
            total[3] += t.draws;
        }
    }
    println!("ALL same {} different {} notes {} draws {}", total[0], total[1], total[2], total[3]);
}
