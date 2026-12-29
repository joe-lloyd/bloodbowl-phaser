use std::{cell::RefCell, rc::Rc};

use wasm_bindgen::{JsCast as _, JsValue, closure::Closure};

type Tick = Closure<dyn FnMut(f64)>;

#[derive(Default)]
struct Loop {
    tick: Option<Tick>,
    request: i32,
}

pub struct Frames(Rc<RefCell<Loop>>);

fn request(tick: &Tick) -> Result<i32, JsValue> {
    let window = web_sys::window().ok_or_else(|| JsValue::from_str("This is not a page"))?;
    window.request_animation_frame(tick.as_ref().unchecked_ref())
}

impl Frames {
    pub fn run(mut work: impl FnMut(f64) + 'static) -> Result<Self, JsValue> {
        let state = Rc::new(RefCell::new(Loop::default()));
        let again = Rc::downgrade(&state);
        let mut last = None;
        let tick = Closure::<dyn FnMut(f64)>::new(move |now: f64| {
            if let Some(state) = again.upgrade() {
                let next = state.borrow().tick.as_ref().map(request);
                state.borrow_mut().request = next.and_then(Result::ok).unwrap_or(0);
            }
            work(now - last.replace(now).unwrap_or(now));
        });
        let request = request(&tick)?;
        *state.borrow_mut() = Loop {
            tick: Some(tick),
            request,
        };
        Ok(Self(state))
    }
}

impl Drop for Frames {
    fn drop(&mut self) {
        let cancelled = web_sys::window()
            .map(|window| window.cancel_animation_frame(self.0.borrow().request));
        debug_assert!(
            cancelled.is_none_or(|cancelled| cancelled.is_ok()),
            "The browser cancels a frame it promised"
        );
    }
}
