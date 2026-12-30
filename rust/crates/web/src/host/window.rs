use std::rc::Rc;

use pitch::{board::Board, show::Show, stage::Size};
use screen::{Fit, Frames, Pointers, Pulse, Screen};
use wasm_bindgen::JsValue;
use web_sys::HtmlCanvasElement;

use super::{device::read_device, files::Depot};

pub(super) struct Window {
    pub(super) board: Board,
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

impl Window {
    pub(super) fn open(canvas: &HtmlCanvasElement, opening: &Opening) -> Result<Self, JsValue> {
        let Opening {
            show,
            depot,
            frames,
        } = opening;
        let container = canvas
            .parent_element()
            .ok_or_else(|| JsValue::from_str("Put the canvas in a container"))?;
        let wake = {
            let frames = Frames::clone(frames);
            move || frames.wake()
        };
        depot.wake.replace(Rc::new(wake.clone()));
        let fit = Fit::new(canvas, &container, wake.clone())?;
        let stage = show.stage();
        stage.resize(fit.refit()?.unwrap_or(Size::new(1.0, 1.0)));
        let screen = Rc::new(Screen::new(canvas, stage, wake.clone())?);
        if depot.screen.set(Rc::clone(&screen)).is_err() {
            return Err(JsValue::from_str("This match has a canvas already"));
        }
        show.set_device(read_device());
        let hands = Show::clone(show);
        let pointers = Pointers::new(canvas, move |input| {
            hands.touch(&input);
            wake();
        })?;
        let board = Board::build(show);
        Projector {
            show: Show::clone(show),
            screen,
            fit,
        }
        .run(frames);
        Ok(Self {
            board,
            _pointers: pointers,
        })
    }
}
