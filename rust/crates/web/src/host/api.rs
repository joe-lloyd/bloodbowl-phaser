use std::{
    cell::{Cell, OnceCell, RefCell},
    rc::Rc,
};

use boundary::{canonical, fnv1a};
use domain::{
    commands::Command,
    engine::Engine,
    events::Event,
    ids::{PlayerId, TeamId},
    json::{Json, Record},
    legal::{legal_actions, legal_actions_for},
    square::Square,
    wire::Wire as _,
};
use js_sys::{Function, Promise};
use pitch::{
    freeze::Dice,
    iso::grid_to_pixel,
    playback::{Pace, Sprites},
    show::{Company, Outcome, Setting, Show, Viewer},
    stage::{Size, Stage},
};
use screen::{CanvasFonts, Frames};
use wasm_bindgen::{JsValue, prelude::wasm_bindgen};
use web_sys::HtmlCanvasElement;

use super::{
    create::{fresh, resumed, resynced},
    files::{Depot, Shelf},
    painters::Painters,
    promise::promise,
    text::{deed_text, failed, read},
    told::Told,
    window::{Opening, Window},
};

#[wasm_bindgen]
pub struct Host {
    show: Show,
    depot: Rc<Depot>,
    frames: Frames,
    window: OnceCell<Window>,
    told: Rc<RefCell<Told>>,
    is_closed: Cell<bool>,
}

fn changed_fields(told: &RefCell<Told>, show: &Show) -> Option<String> {
    let changes = told.borrow_mut().changes(show.seen());
    changes.as_ref().map(canonical)
}

fn answer(outcome: Outcome) -> String {
    let (ok, reason) = match outcome {
        Outcome::Done => (true, None),
        Outcome::Refused(reason) => (false, Some(reason)),
        Outcome::Later => (true, Some("later".to_owned())),
    };
    let reason = reason.map(|reason| ("reason".to_owned(), Json::Text(reason)));
    let told = [("ok".to_owned(), Json::Flag(ok))]
        .into_iter()
        .chain(reason);
    canonical(&Json::Record(told.collect::<Record>()))
}

fn hosted(engine: Engine, seed: u32) -> Result<Host, JsValue> {
    let stage = Stage::new(Rc::new(CanvasFonts::new()?), Size::new(1.0, 1.0));
    let depot = Rc::new(Depot {
        stage: stage.clone(),
        screen: OnceCell::new(),
        wake: RefCell::new(Rc::new(|| {})),
        painters: Painters::default(),
        pictures: RefCell::default(),
    });
    let show = Show::new(Setting {
        stage,
        engine,
        files: Rc::new(Shelf(Rc::clone(&depot))),
        seed,
    });
    show.set_figures(boundary::figures());
    Ok(Host {
        show,
        depot,
        frames: Frames::default(),
        window: OnceCell::new(),
        told: Rc::default(),
        is_closed: Cell::new(false),
    })
}

#[wasm_bindgen]
impl Host {
    #[wasm_bindgen(js_name = throwTray)]
    #[must_use]
    pub fn throw_tray(sides: &[u8], seed: u32) -> Option<Vec<f64>> {
        pitch::tray::tumble(sides, seed)
    }

    pub fn fresh(options: &str, seed: u32) -> Result<Self, JsValue> {
        hosted(fresh(&read(options)?).map_err(failed)?, seed)
    }

    pub fn resume(save: &str, seed: u32) -> Result<Self, JsValue> {
        hosted(resumed(&read(save)?).map_err(failed)?, seed)
    }

    pub fn resync(&self, state: &str) -> Result<(), JsValue> {
        self.show.resync(resynced(&read(state)?).map_err(failed)?);
        self.frames.wake();
        Ok(())
    }

    pub fn attach(&self, canvas: &HtmlCanvasElement) -> Result<(), JsValue> {
        let window = Window::open(
            canvas,
            &Opening {
                show: &self.show,
                depot: &self.depot,
                frames: &self.frames,
            },
        )?;
        self.window
            .set(window)
            .map_err(|_window| JsValue::from_str("This match has a canvas already"))
    }

    #[wasm_bindgen(js_name = onEvent)]
    pub fn on_event(&self, call: Function) {
        let show = self.show.clone();
        let sent = Rc::clone(&self.told);
        self.show.set_page(move |event| {
            let data = event.data(&show.seen().names());
            let data = data.map_or(JsValue::UNDEFINED, |data| canonical(&data).into());
            let changes = changed_fields(&sent, &show).map_or(JsValue::UNDEFINED, JsValue::from);
            let told = call.call3(&JsValue::NULL, &event.name().into(), &data, &changes);
            debug_assert!(told.is_ok(), "The page listens without failing");
        });
    }

    #[wasm_bindgen(js_name = onDeed)]
    pub fn on_deed(&self, call: Function) {
        let show = self.show.clone();
        self.show.set_witness(move |deed| {
            let deed = deed_text(deed, &show.live().names());
            let told = call.call1(&JsValue::NULL, &deed.into());
            debug_assert!(told.is_ok(), "The page takes a deed without failing");
        });
    }

    #[wasm_bindgen(js_name = onRest)]
    pub fn on_rest(&self, call: Function) {
        let show = self.show.clone();
        let sent = Rc::clone(&self.told);
        self.show.set_rest(move || {
            let Some(changes) = changed_fields(&sent, &show) else {
                return;
            };
            let told = call.call1(&JsValue::NULL, &changes.into());
            debug_assert!(told.is_ok(), "The page rests without failing");
        });
    }

    #[wasm_bindgen(js_name = onCommand)]
    pub fn on_command(&self, call: Function) {
        let show = self.show.clone();
        self.show.set_desk(move |command| {
            let command = canonical(&command.to_json(&show.live().names()));
            let told = call.call1(&JsValue::NULL, &command.into());
            debug_assert!(told.is_ok(), "The page takes a command without failing");
        });
    }

    pub fn execute(&self, command: &str) -> Result<String, JsValue> {
        let names = self.show.live().names();
        let command = match Command::from_json(&read(command)?, &names) {
            Ok(command) => command,
            Err(reason) => return Ok(answer(Outcome::Refused(reason))),
        };
        let outcome = self.show.execute(&command);
        self.frames.wake();
        Ok(answer(outcome))
    }

    #[wasm_bindgen(js_name = rehearseKickoff)]
    pub fn rehearse_kickoff(&self, text: &str) -> Result<String, JsValue> {
        let kick = boundary::rehearsed(&read(text)?, &self.show.live().names()).map_err(failed)?;
        let outcome = self.show.rehearse_kickoff(kick);
        self.frames.wake();
        Ok(answer(outcome))
    }

    #[wasm_bindgen(js_name = beginMatch)]
    #[must_use]
    pub fn begin_match(&self) -> String {
        let outcome = self.show.begin_match();
        self.frames.wake();
        answer(outcome)
    }

    #[wasm_bindgen(js_name = tossCoin)]
    #[must_use]
    pub fn toss_coin(&self) -> Option<String> {
        let winner = self.show.toss_coin()?;
        self.frames.wake();
        let game = self.show.live();
        let team = game.teams.get(winner.place())?;
        Some(team.card.key.to_string())
    }

    #[wasm_bindgen(js_name = eventNames)]
    #[must_use]
    pub fn event_names() -> Vec<String> {
        Event::NAMES.iter().map(ToString::to_string).collect()
    }

    #[wasm_bindgen(js_name = visibleHighlights)]
    #[must_use]
    pub fn visible_highlights(&self) -> Vec<i32> {
        self.window
            .get()
            .into_iter()
            .flat_map(|window| window.board.pitch.visible_highlights())
            .flat_map(|square| [square.column(), square.row()])
            .collect()
    }

    #[wasm_bindgen(js_name = cameraState)]
    #[must_use]
    pub fn camera_state(&self) -> Vec<f64> {
        let camera = self.show.stage().camera();
        let centre = camera.midpoint();
        Vec::from([
            camera.zoom(),
            centre.x,
            centre.y,
            f64::from(u8::from(camera.is_panning())),
            f64::from(u8::from(camera.is_zooming())),
        ])
    }

    #[wasm_bindgen(js_name = pitchLayers)]
    #[must_use]
    pub fn pitch_layers(&self) -> Vec<String> {
        self.window
            .get()
            .into_iter()
            .flat_map(|window| window.board.pitch.layer_names())
            .map(str::to_owned)
            .collect()
    }

    #[wasm_bindgen(js_name = dugoutToCanvas)]
    #[must_use]
    pub fn dugout_to_canvas(&self, seat: usize) -> Vec<f64> {
        let camera = self.show.stage().camera();
        self.window
            .get()
            .into_iter()
            .flat_map(|window| window.board.camera.dugout(seat))
            .flat_map(|world| {
                let point = camera.screen_point(*world);
                [point.x, point.y]
            })
            .collect()
    }

    #[wasm_bindgen(js_name = squareToCanvas)]
    #[must_use]
    pub fn square_to_canvas(&self, x: i32, y: i32) -> Vec<f64> {
        let world = grid_to_pixel(Square::of(x, y));
        let at = self.show.stage().camera().screen_point(world);
        Vec::from([at.x, at.y])
    }

    pub fn send(&self, name: &str, data: Option<String>) -> Result<bool, JsValue> {
        let data = data.map_or(Ok(Json::Null), |data| read(&data))?;
        let names = self.show.live().names();
        let event = Event::read((name, &data), &names).map_err(failed)?;
        let is_known = event.is_some();
        if let Some(event) = event {
            self.show.hear_page(&event);
            self.frames.wake();
        }
        Ok(is_known)
    }

    #[wasm_bindgen(js_name = setViewer)]
    pub fn set_viewer(&self, company: &str, team: Option<String>) -> Result<(), JsValue> {
        let company = match company {
            "local" => Company::Local,
            "computer" => Company::Computer,
            "online" => Company::Online,
            other => return Err(failed(format!("Unknown company {other}"))),
        };
        let names = self.show.live().names();
        let team = team
            .map(|team| TeamId::from_json(&Json::Text(team), &names))
            .transpose()
            .map_err(failed)?;
        self.show.set_viewer(Viewer { company, team });
        Ok(())
    }

    #[wasm_bindgen(js_name = setPaced)]
    pub fn set_paced(&self, is_paced: bool) {
        let pace = if is_paced { Pace::Real } else { Pace::Skipped };
        self.show.playback().set_pace(pace);
        self.frames.wake();
    }

    #[wasm_bindgen(js_name = diceFlight)]
    pub fn dice_flight(&self, is_flying: bool) -> Promise {
        let dice = if is_flying {
            Dice::Flying
        } else {
            Dice::Landed
        };
        let stopped = self
            .window
            .get()
            .map(|window| window.board.freeze.dice_flight(dice));
        self.frames.wake();
        promise(self.show.playback(), async move {
            if let Some(stopped) = stopped {
                stopped.await;
            }
        })
    }

    #[must_use]
    pub fn state(&self) -> String {
        canonical(&self.show.live().whole_state())
    }

    #[wasm_bindgen(js_name = onlineState)]
    #[must_use]
    pub fn online_state(&self) -> String {
        canonical(&self.show.live().online_state())
    }

    #[must_use]
    pub fn shown(&self) -> String {
        canonical(&self.show.seen().whole_state())
    }

    #[must_use]
    pub fn changes(&self) -> Option<String> {
        changed_fields(&self.told, &self.show)
    }

    pub fn save(&self, saved_at: f64) -> Result<String, JsValue> {
        let saved_at = format!("{saved_at:.0}").parse().unwrap_or_default();
        let save = self.show.live().match_save(saved_at).map_err(failed)?;
        Ok(canonical(&save))
    }

    #[wasm_bindgen(js_name = legalActions)]
    pub fn legal_actions(&self, player: Option<String>) -> Result<String, JsValue> {
        let game = self.show.live();
        let names = game.names();
        let legal = match player {
            Some(player) => {
                let focus = PlayerId::from_json(&Json::Text(player), &names).map_err(failed)?;
                legal_actions_for(&game, focus)
            }
            None => legal_actions(&game),
        };
        Ok(canonical(&legal.to_json(&names)))
    }

    #[must_use]
    pub fn checksum(&self) -> String {
        fnv1a(&self.state())
    }

    #[must_use]
    pub fn pending(&self) -> Option<String> {
        let game = self.show.seen();
        let pending = game.pending.as_ref()?;
        Some(canonical(&pending.to_json(&game.names())))
    }

    #[wasm_bindgen(js_name = isSuspended)]
    #[must_use]
    pub fn is_suspended(&self) -> bool {
        self.show.read_engine(Engine::is_suspended)
    }

    #[wasm_bindgen(js_name = isAtRest)]
    #[must_use]
    pub fn is_at_rest(&self) -> bool {
        self.show.read_engine(Engine::is_at_rest)
    }

    #[wasm_bindgen(js_name = isCaughtUp)]
    #[must_use]
    pub fn is_caught_up(&self) -> bool {
        self.show.playback().is_caught_up()
    }

    #[wasm_bindgen(js_name = caughtUp)]
    pub fn caught_up(&self) -> Promise {
        let playback = self.show.playback();
        promise(playback, playback.caught_up())
    }

    pub fn settled(&self, are_sprites_held: bool) -> Promise {
        let sprites = if are_sprites_held {
            Sprites::Held
        } else {
            Sprites::Moving
        };
        let playback = self.show.playback();
        let settled = promise(playback, playback.settled(sprites));
        self.frames.wake();
        settled
    }

    pub fn destroy(&self) {
        if !self.is_closed.replace(true) {
            self.frames.stop();
            self.depot.painters.stop();
            self.show.close();
        }
    }
}
