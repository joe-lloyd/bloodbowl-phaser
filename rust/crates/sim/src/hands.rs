use std::{
    cell::RefCell,
    collections::{BTreeMap, BTreeSet},
    path::{Path, PathBuf},
    process::ExitCode,
    rc::Rc,
};

use boundary::{canonical, fnv1a, library, read_lines};
use domain::{
    commands::Command,
    engine::Engine,
    events::Event,
    game::{Match, Voice},
    ids::PlayerId,
    json::{Json, Record},
    kickoff::kick_record::kickoff_turn_of,
    restore::{Rulebook, restore},
    rules::{jump::RouteStep, pass_range::PassType},
    service::CALLS,
    square::Square,
    wire::{Names, Wire as _},
};
use pitch::{
    ground::{Focus, JumpFan, Layer, RouteRoll},
    interaction::{Interaction, InteractionPitch, InteractionScene, Ports},
    iso::grid_to_pixel,
    playback::{Drawing, Pace},
    show::{Arrival, Files, Missing, Setting, Show},
    stage::{Filter, Font, FontHeight, Fonts, Page, Point, Size, Stage},
    tasks::Moment,
};

use crate::replay::say;

const TICK_MS: f64 = 10.0;
const TICKS: usize = 30;

type Lines = Rc<RefCell<Vec<String>>>;

struct NoLetters;

impl Fonts for NoLetters {
    fn height(&self, _font: &Font) -> FontHeight {
        FontHeight {
            ascent: 0.0,
            descent: 0.0,
        }
    }

    fn width(&self, _font: &Font, _text: &str) -> f64 {
        0.0
    }
}

struct NoFiles;

fn missing<T: 'static>() -> Arrival<T> {
    Box::pin(async { Err(Missing) })
}

impl Files for NoFiles {
    fn json(&self, _path: &str) -> Arrival<Json> {
        missing()
    }

    fn bytes(&self, _path: &str) -> Arrival<Rc<[u8]>> {
        missing()
    }

    fn picture(&self, _path: &str, _filter: Filter) -> Arrival<Page> {
        missing()
    }

    fn pixels(&self, _page: Page, _rgba: &[u8]) -> Moment {
        Moment::new()
    }
}

struct Sketch {
    lines: Lines,
    names: Names,
    is_lit: bool,
}

fn at(square: Square) -> String {
    format!("{},{}", square.x, square.y)
}

fn joined(words: impl IntoIterator<Item = String>) -> String {
    words.into_iter().collect::<Vec<_>>().join(" ")
}

fn all(squares: &[Square]) -> String {
    joined(squares.iter().copied().map(at))
}

fn step_text(step: RouteStep) -> String {
    let over = step.over.map_or_default(|over| format!("^{}", at(over)));
    let reckless = if step.reckless == Some(true) { "!" } else { "" };
    format!("{}{over}{reckless}", at(step.square))
}

fn roll_text(roll: RouteRoll) -> String {
    format!(
        "{} {} {} {}",
        roll.kind,
        roll.target,
        at(roll.square),
        u8::from(roll.can_reroll)
    )
}

fn rolls_text(rolls: &[RouteRoll]) -> String {
    joined(rolls.iter().copied().map(roll_text))
}

const fn layer_name(layer: Layer) -> &'static str {
    match layer {
        Layer::Highlight => "highlight",
        Layer::BiteTarget => "bite_target",
        Layer::SetupZone => "setup_zone",
        Layer::TackleZone => "tackle_zone",
        Layer::RangeOverlay => "range_overlay",
        Layer::SprintRisk => "sprint_risk",
        Layer::DodgeRisk => "dodge_risk",
        Layer::PathDot => "path_dot",
        Layer::PathLine => "path_line",
        Layer::PathRollLabel => "path_roll_label",
        Layer::AssistRing => "assist_ring",
        Layer::HoverCursor => "hover_cursor",
        Layer::PassZone => "pass_zone",
        Layer::PassLine => "pass_line",
        Layer::PassIntercept => "pass_intercept",
        Layer::PassRangeLabel => "pass_range_label",
        Layer::InterceptRollLabel => "intercept_roll_label",
        Layer::HandoffTarget => "handoff_target",
    }
}

impl Sketch {
    fn draw(&self, line: impl Into<String>) {
        self.lines.borrow_mut().push(line.into());
    }

    fn light(&self, word: &str, player: PlayerId) {
        let name = self.names.players.get(player.place());
        if let Some(name) = name.filter(|_| self.is_lit) {
            self.draw(format!("{word} {name}"));
        }
    }
}

impl InteractionPitch for Sketch {
    fn clear_highlights(&self) {
        self.draw("clear highlights");
    }

    fn clear_path(&self) {
        self.draw("clear path");
    }

    fn clear_hover(&self) {
        self.draw("clear hover");
    }

    fn clear_pass_visualization(&self) {
        self.draw("clear passes");
    }

    fn clear_layer(&self, layer: Layer) {
        self.draw(format!("clear {}", layer_name(layer)));
    }

    fn highlight_square(&self, square: Square, color: u32) {
        self.draw(format!("mark {} {color}", at(square)));
    }

    fn highlight_crowd_square(&self, square: Square, color: u32) {
        self.draw(format!("mark crowd {} {color}", at(square)));
    }

    fn highlight_hover_square(&self, square: Square, focus: Focus) {
        let focus = match focus {
            Focus::Square => "square",
            Focus::Target => "target",
        };
        self.draw(format!("hover {} {focus}", at(square)));
    }

    fn draw_movement_path(&self, path: &[RouteStep], rolls: &[RouteRoll], movement_left: i32) {
        let path = joined(path.iter().copied().map(step_text));
        self.draw(format!(
            "path {path} | {} | {movement_left}",
            rolls_text(rolls)
        ));
    }

    fn draw_jump_targets(&self, fan: &JumpFan) {
        let landings = fan.landings.iter();
        let landings = joined(
            landings
                .map(|landing| format!("{}({})", at(landing.square), rolls_text(&landing.rolls))),
        );
        let hovered = fan.hovered.map_or_else(|| "-".to_owned(), at);
        self.draw(format!("jump {} | {landings} | {hovered}", at(fan.from)));
    }

    fn draw_range_overlay(&self, reachable: &[Square]) {
        self.draw(format!("range {}", all(reachable)));
    }

    fn draw_sprint_risks(&self, risks: &[Square]) {
        self.draw(format!("sprints {}", all(risks)));
    }

    fn draw_tackle_zones(&self, zones: &[Square]) {
        self.draw(format!("zones {}", all(zones)));
    }

    fn draw_pass_zones(&self, zones: &[(Square, PassType)]) {
        let zones = zones
            .iter()
            .map(|(square, kind)| format!("{}:{kind}", at(*square)));
        self.draw(format!("reach {}", joined(zones)));
    }

    fn draw_pass_line(&self, from: Square, to: Square, kind: Option<PassType>) {
        let kind = kind.map_or("Out of Range", PassType::word);
        self.draw(format!("throw {} {} {kind}", at(from), at(to)));
    }

    fn draw_intercept_zone(
        &self,
        (from, to): (Square, Square),
        zone: &[Square],
        threats: &[Square],
    ) {
        self.draw(format!(
            "band {} {} | {} | {}",
            at(from),
            at(to),
            all(zone),
            all(threats)
        ));
    }

    fn draw_interception_rolls(&self, rolls: &[(Square, i32)]) {
        let rolls = rolls
            .iter()
            .map(|(square, target)| format!("{} {target}", at(*square)));
        self.draw(format!("cuts {}", joined(rolls)));
    }

    fn draw_handoff_targets(&self, targets: &[Square]) {
        self.draw(format!("gifts {}", all(targets)));
    }

    fn draw_assist_rings(&self, ours: &[Square], theirs: &[Square]) {
        self.draw(format!("rings {} | {}", all(ours), all(theirs)));
    }
}

impl InteractionScene for Sketch {
    fn highlight_player(&self, player: PlayerId, _color: u32) {
        self.light("light", player);
    }

    fn unhighlight_player(&self, player: PlayerId) {
        self.light("unlight", player);
    }

    fn player_settled(&self, _player: PlayerId) -> Drawing {
        Box::pin(async {})
    }
}

const TOLD: [&str; 15] = [
    "playerSelected",
    "ui:showPlayerInfo",
    "ui:hidePlayerInfo",
    "ui:targetRollPreview",
    "ui:routePreview",
    "ui:passAimed",
    "ui:actionPlan",
    "ui:updateActionSteps",
    "game:actionModeChanged",
    "game:playerMovedInAction",
    "camera:chooseNextPlayer",
    "ui:requestConfirmation",
    "ui:rollBlockDice",
    "ui:notification",
    "ui:blockDialog",
];

fn without(json: Json, key: &str) -> Json {
    let Json::Record(mut record) = json else {
        return json;
    };
    record.remove(key);
    Json::Record(record)
}

fn shortened(event: &Event, names: &Names) -> Json {
    if let Event::PlayerSelected(selected) = event {
        return selected
            .player
            .as_ref()
            .map(|player| player.id)
            .to_json(names);
    }
    if let Event::BlockDialog(dialog) = event {
        return Json::Record(Record::from([
            ("attackerId".to_owned(), dialog.attacker.to_json(names)),
            ("defenderId".to_owned(), dialog.defender.to_json(names)),
            (
                "dice".to_owned(),
                Json::Whole(dialog.analysis.dice_count.into()),
            ),
            ("uphill".to_owned(), Json::Flag(dialog.analysis.is_uphill)),
        ]));
    }
    let data = event.data(names).unwrap_or(Json::Null);
    if matches!(event, Event::TargetRollPreview(_)) {
        return without(data, "anchor");
    }
    data
}

const CLEARED: [(&str, &[&str]); 10] = [
    ("highlights", &["mark", "zones", "range", "sprints"]),
    ("path", &["path", "jump"]),
    ("passes", &["reach", "throw", "band", "cuts", "gifts"]),
    ("highlight", &["mark"]),
    ("range_overlay", &["range"]),
    ("sprint_risk", &["sprints"]),
    ("assist_ring", &["rings"]),
    ("pass_intercept", &["band"]),
    ("intercept_roll_label", &["cuts"]),
    ("hover", &["hover"]),
];

const LASTING: [&str; 6] = [
    "playerSelected",
    "ui:targetRollPreview",
    "ui:routePreview",
    "ui:passAimed",
    "ui:actionPlan",
    "ui:updateActionSteps",
];

const PASSING: [&str; 2] = ["game:playerMovedInAction", "camera:chooseNextPlayer"];

#[derive(Default)]
struct Picture {
    shown: BTreeMap<String, String>,
    lit: BTreeSet<String>,
}

impl Picture {
    fn clear(&mut self, what: &str) {
        let gone = CLEARED.iter().find(|(name, _)| *name == what);
        for word in gone.into_iter().flat_map(|(_, words)| words.iter()) {
            self.shown.remove(*word);
        }
    }

    fn draw(&mut self, line: &str) -> Option<String> {
        let mut words = line.split(' ');
        let (word, second) = (
            words.next().unwrap_or_default(),
            words.next().unwrap_or_default(),
        );
        match word {
            "clear" => self.clear(second),
            "light" => {
                self.lit.insert(second.to_owned());
            }
            "unlight" => {
                self.lit.remove(second);
            }
            "mark" => {
                let marks = self.shown.entry("mark".to_owned()).or_default();
                marks.push(';');
                marks.push_str(line);
            }
            "tell" if LASTING.contains(&second) => {
                self.shown.insert(second.to_owned(), line.to_owned());
            }
            "tell" => return (!PASSING.contains(&second)).then(|| line.to_owned()),
            _ => {
                self.clear(if word == "path" { "path" } else { "" });
                self.shown.insert(word.to_owned(), line.to_owned());
            }
        }
        None
    }

    fn after(&mut self, lines: &[String]) -> Vec<String> {
        let mut once: Vec<String> = lines.iter().filter_map(|line| self.draw(line)).collect();
        once.sort();
        if self
            .shown
            .get("playerSelected")
            .is_some_and(|line| line.ends_with(" null"))
        {
            self.shown.remove("ui:updateActionSteps");
        }
        let mut shown: Vec<String> = self.shown.values().cloned().collect();
        shown.sort();
        let lit = format!("lit {}", joined(self.lit.iter().cloned()));
        once.into_iter().chain(shown).chain([lit]).collect()
    }
}

struct Hands {
    show: Show,
    interaction: Rc<Interaction>,
    lines: Lines,
    names: Names,
}

fn number_at(input: &Json, place: usize) -> Result<i32, String> {
    let number = input
        .list()
        .and_then(|words| words.get(place))
        .and_then(Json::whole);
    number
        .and_then(|number| i32::try_from(number).ok())
        .ok_or_else(|| format!("no number in {input:?}"))
}

fn point_of(input: &Json) -> Result<Point, String> {
    Ok(grid_to_pixel(Square::of(
        number_at(input, 1)?,
        number_at(input, 2)?,
    )))
}

fn word_at(input: &Json, place: usize) -> Result<&str, String> {
    let word = input
        .list()
        .and_then(|words| words.get(place))
        .and_then(Json::text);
    word.ok_or_else(|| format!("no word in {input:?}"))
}

fn is_quick(input: &Json) -> Result<bool, String> {
    Ok(["hover", "leave", "drag"].contains(&word_at(input, 0)?))
}

impl Hands {
    fn new(save: &Json) -> Result<Self, String> {
        let game = restore(
            save,
            Rulebook {
                calls: &CALLS,
                library: library(),
            },
        )?;
        let (names, is_lit) = (game.names(), kickoff_turn_of(&game).is_none());
        let show = Show::new(Setting {
            stage: Stage::new(Rc::new(NoLetters), Size::new(1000.0, 800.0)),
            engine: Engine::new(Match {
                voice: Voice::Showing,
                ..game
            }),
            files: Rc::new(NoFiles),
            seed: 1,
        });
        show.playback().set_pace(Pace::Skipped);
        let lines = Lines::default();
        let sketch = || Sketch {
            lines: Rc::clone(&lines),
            names: names.clone(),
            is_lit,
        };
        let interaction = Interaction::on(
            &show,
            Ports {
                pitch: Rc::new(sketch()),
                scene: Rc::new(sketch()),
            },
        );
        show.playback().start();
        show.step(0.0);
        lines.take();
        let (diary, known) = (Rc::clone(&lines), names.clone());
        show.set_page(move |event| {
            if TOLD.contains(&event.name()) {
                let data = canonical(&shortened(event, &known));
                diary
                    .borrow_mut()
                    .push(format!("tell {} {data}", event.name()));
            }
        });
        Ok(Self {
            show,
            interaction,
            lines,
            names,
        })
    }

    fn send(&self, input: &Json) -> Result<(), String> {
        let data = input
            .list()
            .and_then(|words| words.get(2))
            .unwrap_or(&Json::Null);
        let name = word_at(input, 1)?;
        let event =
            Event::read((name, data), &self.names)?.ok_or_else(|| format!("no event {name}"))?;
        self.show.tell(&event);
        Ok(())
    }

    fn command(&self, input: &Json) -> Result<(), String> {
        let command = input
            .list()
            .and_then(|words| words.get(1))
            .unwrap_or(&Json::Null);
        self.show
            .command(&Command::from_json(command, &self.names)?);
        Ok(())
    }

    fn perform(&self, input: &Json) -> Result<(), String> {
        match word_at(input, 0)? {
            "press" => self.interaction.handle_pointer_down(point_of(input)?),
            "hover" => self.interaction.handle_pointer_move(point_of(input)?),
            "take" => {
                self.interaction.start_route_drag(point_of(input)?);
            }
            "drag" => self.interaction.drag_route_to(point_of(input)?),
            "leave" => self.interaction.leave_pitch(),
            "escape" => self.interaction.deselect_player(),
            "send" => self.send(input)?,
            "command" => self.command(input)?,
            other => return Err(format!("no input {other}")),
        }
        Ok(())
    }

    fn put(&self, input: &Json) -> Result<Vec<String>, String> {
        self.perform(input)?;
        if !is_quick(input)? {
            for _ in 0..TICKS {
                self.show.step(TICK_MS);
            }
            let state = fnv1a(&canonical(&self.show.live().whole_state()));
            self.lines.borrow_mut().push(format!("state {state}"));
        }
        Ok(self.lines.take())
    }
}

fn first_difference(wanted: &[&str], found: &[String]) -> String {
    let count = wanted.len().max(found.len());
    let line = |place: usize| {
        (
            wanted.get(place).copied(),
            found.get(place).map(String::as_str),
        )
    };
    let differs = (0..count)
        .map(|place| (place, line(place)))
        .find(|(_, (one, other))| one != other);
    differs.map_or_default(|(place, (one, other))| {
        let missing = "(nothing)";
        format!(
            "line {place}\n  ts   {}\n  rust {}",
            one.unwrap_or(missing),
            other.unwrap_or(missing)
        )
    })
}

fn texts_at<'a>(board: &'a Json, key: &str, place: usize) -> Option<Vec<&'a str>> {
    let log = board.get(key)?.list()?.get(place)?.list()?;
    Some(log.iter().filter_map(Json::text).collect())
}

#[derive(Default)]
struct Tally {
    boards: usize,
    exact: usize,
    settled: usize,
    asked: usize,
    raced: usize,
    different: usize,
}

struct Board<'a> {
    name: &'a str,
    json: &'a Json,
}

impl Board<'_> {
    fn list(&self, key: &str) -> Result<&[Json], String> {
        let list = self.json.get(key).and_then(Json::list);
        list.ok_or_else(|| format!("{}: no {key}", self.name))
    }

    fn is_same(&self, key: &str, place: usize, lines: &[String]) -> bool {
        self.at(key, place).and_then(Json::text) == Some(fnv1a(&lines.join("\n")).as_str())
    }

    fn at(&self, key: &str, place: usize) -> Option<&Json> {
        self.json.get(key)?.list()?.get(place)
    }

    fn flag_at(&self, key: &str, place: usize) -> bool {
        self.at(key, place) == Some(&Json::Flag(true))
    }

    fn is_same_question(&self, place: usize, lines: &[String]) -> bool {
        let state = lines.iter().rfind(|line| line.starts_with("state"));
        self.flag_at("asks", place)
            && self.at("states", place).and_then(Json::text) == state.map(String::as_str)
    }

    fn tell(&self, (place, input): (usize, &Json), (key, lines): (&str, &[String])) {
        let command = self
            .json
            .get("at")
            .and_then(Json::whole)
            .unwrap_or_default();
        let wanted = texts_at(self.json, key, place);
        let what = wanted.map_or_default(|wanted| first_difference(&wanted, lines));
        let input = canonical(input);
        say(&format!(
            "DIFFERENT {} command {command} input {place} {input} {key}: {what}",
            self.name
        ));
    }

    fn tell_both(&self, place: usize, lines: &[String]) {
        for line in texts_at(self.json, "logs", place).into_iter().flatten() {
            say(&format!("    ts   {line}"));
        }
        for line in lines {
            say(&format!("    rust {line}"));
        }
    }

    fn matches_input(
        &self,
        tally: &mut Tally,
        (place, is_quick): (usize, bool),
        (lines, settled): (&[String], &[String]),
    ) -> bool {
        let count = if self.is_same("sums", place, lines) {
            &mut tally.exact
        } else if !is_quick && self.is_same("settled", place, settled) {
            &mut tally.settled
        } else if self.is_same_question(place, lines) {
            &mut tally.asked
        } else {
            return false;
        };
        *count = count.saturating_add(1);
        true
    }

    fn compare(&self, tally: &mut Tally) -> Result<(), String> {
        let hands = Hands::new(self.json.get("save").ok_or("no save")?)?;
        let mut picture = Picture::default();
        for (place, input) in self.list("inputs")?.iter().enumerate() {
            let lines = hands.put(input)?;
            let settled = picture.after(&lines);
            let is_quick = is_quick(input)?;
            if self.matches_input(tally, (place, is_quick), (&lines, &settled)) {
                continue;
            }
            if self.flag_at("races", place) {
                tally.raced = tally.raced.saturating_add(1);
                break;
            }
            tally.different = tally.different.saturating_add(1);
            let shown = if is_quick {
                ("logs", lines.as_slice())
            } else {
                ("pictures", settled.as_slice())
            };
            self.tell((place, input), shown);
            self.tell_both(place, &lines);
            break;
        }
        hands.show.close();
        Ok(())
    }
}

fn compare_file(file: &Path, tally: &mut Tally) -> Result<(), String> {
    let name = file
        .file_stem()
        .map_or_default(|name| name.to_string_lossy().into_owned());
    for json in read_lines(file)? {
        tally.boards = tally.boards.saturating_add(1);
        Board {
            name: &name,
            json: &json,
        }
        .compare(tally)?;
    }
    Ok(())
}

pub(crate) fn compare_all(files: &[PathBuf]) -> ExitCode {
    let mut tally = Tally::default();
    let mut is_broken = false;
    for file in files {
        if let Err(problem) = compare_file(file, &mut tally) {
            say(&format!("BROKEN {}: {problem}", file.display()));
            is_broken = true;
        }
    }
    let Tally {
        boards,
        exact,
        settled,
        asked,
        raced,
        different,
    } = tally;
    say(&format!(
        "{boards} boards: {exact} inputs the same line for line, {settled} the same once the engine rests, {asked} the same state while it asks, {raced} boards end where TypeScript moves before its engine is done, {different} boards differ"
    ));
    if different == 0 && raced == 0 && !is_broken {
        ExitCode::SUCCESS
    } else {
        ExitCode::FAILURE
    }
}
