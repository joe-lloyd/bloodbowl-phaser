use std::{cell::Cell, rc::Rc};

use pitch::{maths::whole, stage::Size};
use wasm_bindgen::{JsCast as _, JsValue, closure::Closure};
use web_sys::{Element, HtmlCanvasElement, ResizeObserver};

use crate::listener::Listener;

const LARGEST_SCALE: f64 = 2.0;

pub struct Fit {
    canvas: HtmlCanvasElement,
    container: Element,
    is_stale: Rc<Cell<bool>>,
    observer: ResizeObserver,
    _heard: Closure<dyn FnMut()>,
    _resized: Listener,
}

fn pixels(length: f64) -> u32 {
    u32::try_from(whole(length.round())).map_or(1, |length| length.max(1))
}

impl Fit {
    pub fn new(
        canvas: &HtmlCanvasElement,
        container: &Element,
        wake: impl Fn() + Clone + 'static,
    ) -> Result<Self, JsValue> {
        let window = web_sys::window().ok_or_else(|| JsValue::from_str("This is not a page"))?;
        let is_stale = Rc::new(Cell::new(true));
        let (seen, resized) = (Rc::clone(&is_stale), Rc::clone(&is_stale));
        let wake_again = wake.clone();
        let heard = Closure::<dyn FnMut()>::new(move || {
            seen.set(true);
            wake_again();
        });
        let observer = ResizeObserver::new(heard.as_ref().unchecked_ref())?;
        observer.observe(container);
        Ok(Self {
            canvas: canvas.clone(),
            container: container.clone(),
            is_stale,
            observer,
            _heard: heard,
            _resized: Listener::new(&window, "resize", move |_| {
                resized.set(true);
                wake();
            })?,
        })
    }

    #[must_use]
    pub fn ratio() -> f64 {
        let ratio = web_sys::window().map_or(1.0, |window| window.device_pixel_ratio());
        ratio.clamp(1.0, LARGEST_SCALE)
    }

    #[must_use]
    pub fn is_stale(&self) -> bool {
        self.is_stale.get()
    }

    pub fn refit(&self) -> Result<Option<Size>, JsValue> {
        if !self.is_stale.replace(false) {
            return Ok(None);
        }
        let ratio = Self::ratio();
        let room = self.container.get_bounding_client_rect();
        let width = pixels(room.width() * ratio);
        let height = pixels(room.height() * ratio);
        let style = self.canvas.style();
        style.set_property("width", &format!("{}px", f64::from(width) / ratio))?;
        style.set_property("height", &format!("{}px", f64::from(height) / ratio))?;
        if (self.canvas.width(), self.canvas.height()) == (width, height) {
            return Ok(None);
        }
        self.canvas.set_width(width);
        self.canvas.set_height(height);
        Ok(Some(Size::new(f64::from(width), f64::from(height))))
    }
}

impl Drop for Fit {
    fn drop(&mut self) {
        self.observer.disconnect();
    }
}
