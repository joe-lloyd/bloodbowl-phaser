use std::{
    cell::OnceCell,
    rc::{Rc, Weak},
};

use pitch::{
    board::Board,
    camera::{CameraController, Reason},
    show::Show,
    stage::Size,
};
use screen::{Fit, Frames, Hud, KeyPress, Keys, Pointers, Pulse, Screen};
use wasm_bindgen::JsValue;
use web_sys::HtmlCanvasElement;

use super::{device::read_device, files::Depot};

pub(super) struct Window {
    pub(super) board: Board,
    _keys: Keys,
    _pointers: Pointers,
}

pub(super) struct Opening<'a> {
    pub(super) show: &'a Show,
    pub(super) depot: &'a Depot,
    pub(super) frames: &'a Frames,
}

struct Projector {
    show: Show,
    screen: Rc<Screen>,
    fit: Fit,
}

impl Projector {
    fn run(self, frames: &Frames) {
        frames.run(move |delta| self.play(delta));
    }

    fn play(&self, delta: f64) -> Pulse {
        if let Ok(Some(size)) = self.fit.refit() {
            self.show.stage().resize(size);
        }
        self.show.set_device(read_device());
        self.show.step(delta);
        let is_drawn = self.screen.show(self.show.stage());
        if is_drawn == Ok(false) && self.show.is_resting() && !self.fit.is_stale() {
            Pulse::Resting
        } else {
            Pulse::Beating
        }
    }
}

fn hud(
    canvas: &HtmlCanvasElement,
    frames: &Frames,
    steered: &Rc<OnceCell<Weak<CameraController>>>,
) -> Result<Hud, JsValue> {
    let (frames, steered) = (frames.clone(), Rc::clone(steered));
    let on_change = move || {
        if let Some(camera) = steered.get().and_then(Weak::upgrade) {
            camera.refresh_framing(Reason::Hud);
            frames.wake();
        }
    };
    Hud::new(canvas, Rc::new(on_change))
}

fn keys(show: &Show, frames: &Frames) -> Result<Keys, JsValue> {
    let (show, frames) = (show.clone(), frames.clone());
    Keys::new(move |press| {
        match press {
            KeyPress::Pressed(key) => show.press_key(key),
            KeyPress::Held(key) => show.hold_key(key),
            KeyPress::Released(key) => show.let_go_of_key(key),
            KeyPress::AllReleased => show.let_go_of_keys(),
        }
        frames.wake();
    })
}

fn projector(
    canvas: &HtmlCanvasElement,
    opening: &Opening,
    wake: impl Fn() + Clone + 'static,
) -> Result<Projector, JsValue> {
    let Opening { show, depot, .. } = opening;
    let container = canvas
        .parent_element()
        .ok_or_else(|| JsValue::from_str("Put the canvas in a container"))?;
    let fit = Fit::new(canvas, &container, wake.clone())?;
    let stage = show.stage();
    stage.resize(fit.refit()?.unwrap_or(Size::new(1.0, 1.0)));
    let screen = Rc::new(Screen::new(canvas, stage, wake)?);
    if depot.screen.set(Rc::clone(&screen)).is_err() {
        return Err(JsValue::from_str("This match has a canvas already"));
    }
    Ok(Projector {
        show: Show::clone(show),
        screen,
        fit,
    })
}

fn pointers(
    canvas: &HtmlCanvasElement,
    show: &Show,
    wake: impl Fn() + 'static,
) -> Result<Pointers, JsValue> {
    let hands = show.clone();
    Pointers::new(canvas, move |input| {
        hands.touch(&input);
        wake();
    })
}

impl Window {
    pub(super) fn open(canvas: &HtmlCanvasElement, opening: &Opening) -> Result<Self, JsValue> {
        let Opening {
            show,
            depot,
            frames,
        } = opening;
        let beating = Frames::clone(frames);
        let wake = move || beating.wake();
        depot.wake.replace(Rc::new(wake.clone()));
        let projector = projector(canvas, opening, wake.clone())?;
        show.set_device(read_device());
        let steered: Rc<OnceCell<Weak<CameraController>>> = Rc::default();
        show.set_surround(Rc::new(hud(canvas, frames, &steered)?));
        let board = Board::build(show);
        let camera = steered.set(Rc::downgrade(&board.camera));
        debug_assert!(camera.is_ok(), "A window has one camera");
        projector.run(frames);
        Ok(Self {
            board,
            _keys: keys(show, frames)?,
            _pointers: pointers(canvas, show, wake)?,
        })
    }
}
