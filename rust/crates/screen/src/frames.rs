use std::{cell::RefCell, rc::Rc};

use wasm_bindgen::{JsCast as _, JsValue, closure::Closure};

type Tick = Closure<dyn FnMut(f64)>;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Pulse {
    Beating,
    Resting,
}

#[derive(Default)]
struct Loop {
    tick: Option<Tick>,
    request: Option<i32>,
    last: Option<f64>,
}

#[derive(Clone, Default)]
pub struct Frames(Rc<RefCell<Loop>>);

fn request(tick: &Tick) -> Result<i32, JsValue> {
    let window = web_sys::window().ok_or_else(|| JsValue::from_str("This is not a page"))?;
    window.request_animation_frame(tick.as_ref().unchecked_ref())
}

impl Loop {
    fn begin(&mut self, now: f64) -> f64 {
        self.request = None;
        now - self.last.replace(now).unwrap_or(now)
    }

    fn ask(&mut self) {
        if self.request.is_none() {
            let asked = self.tick.as_ref().map(request);
            self.request = asked.and_then(Result::ok);
        }
    }
}

impl Frames {
    pub fn run(&self, mut work: impl FnMut(f64) -> Pulse + 'static) {
        let again = Rc::downgrade(&self.0);
        let tick = Closure::<dyn FnMut(f64)>::new(move |now: f64| {
            let Some(state) = again.upgrade() else {
                return;
            };
            let delta = state.borrow_mut().begin(now);
            let pulse = work(delta);
            let mut state = state.borrow_mut();
            match pulse {
                Pulse::Beating => state.ask(),
                Pulse::Resting if state.request.is_none() => state.last = None,
                Pulse::Resting => {}
            }
        });
        self.0.borrow_mut().tick = Some(tick);
        self.wake();
    }

    pub fn wake(&self) {
        self.0.borrow_mut().ask();
    }

    pub fn stop(&self) {
        let mut state = self.0.borrow_mut();
        let asked = state.request.take();
        let cancelled = asked.and_then(|request| {
            web_sys::window().map(|window| window.cancel_animation_frame(request))
        });
        state.tick = None;
        debug_assert!(
            cancelled.is_none_or(|cancelled| cancelled.is_ok()),
            "The browser cancels a frame it promised"
        );
    }
}
