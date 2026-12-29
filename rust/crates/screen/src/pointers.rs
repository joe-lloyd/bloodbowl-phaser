use std::{cell::RefCell, rc::Rc};

use pitch::stage::{Point, PointerInput, Press};
use wasm_bindgen::{JsCast as _, JsValue};
use web_sys::{Event, HtmlCanvasElement, MouseEvent, PointerEvent, WheelEvent};

use crate::listener::Listener;

const MOUSE: u32 = 0;
const TOUCHES: usize = 2;
const LINE_PIXELS: f64 = 16.0;

type Send = Rc<RefCell<dyn FnMut(PointerInput)>>;

pub struct Pointers {
    _listeners: Vec<Listener>,
}

#[derive(Clone)]
struct Hand {
    canvas: HtmlCanvasElement,
    touches: Rc<RefCell<[Option<i32>; TOUCHES]>>,
    send: Send,
}

impl Hand {
    fn at(&self, event: &MouseEvent) -> Point {
        let shown = self.canvas.get_bounding_client_rect();
        let scale = f64::from(self.canvas.width()) / shown.width().max(1.0);
        Point::new(
            (f64::from(event.client_x()) - shown.x()) * scale,
            (f64::from(event.client_y()) - shown.y()) * scale,
        )
    }

    fn finger(&self, event: &PointerEvent, press: Press) -> Option<u32> {
        if event.pointer_type() != "touch" {
            return Some(MOUSE);
        }
        let mut touches = self.touches.borrow_mut();
        let id = Some(event.pointer_id());
        let wanted = if press == Press::Down && !touches.contains(&id) {
            None
        } else {
            id
        };
        let index = touches.iter().position(|touch| *touch == wanted)?;
        *touches.get_mut(index)? = id.filter(|_| press != Press::Up);
        u32::try_from(index + 1).ok()
    }

    fn press(&self, event: &PointerEvent, press: Press) {
        let Some(id) = self.finger(event, press) else {
            return;
        };
        let input = PointerInput {
            id,
            press,
            at: self.at(event),
            buttons: event.buttons(),
            is_touch: id != MOUSE,
        };
        (self.send.borrow_mut())(input);
    }

    fn turn(&self, event: &WheelEvent) {
        event.prevent_default();
        let step = match event.delta_mode() {
            WheelEvent::DOM_DELTA_LINE => LINE_PIXELS,
            WheelEvent::DOM_DELTA_PAGE => self.canvas.get_bounding_client_rect().height(),
            _ => 1.0,
        };
        let input = PointerInput {
            id: MOUSE,
            press: Press::Wheel(Point::new(event.delta_x() * step, event.delta_y() * step)),
            at: self.at(event),
            buttons: event.buttons(),
            is_touch: false,
        };
        (self.send.borrow_mut())(input);
    }
}

impl Pointers {
    pub fn new(
        canvas: &HtmlCanvasElement,
        send: impl FnMut(PointerInput) + 'static,
    ) -> Result<Self, JsValue> {
        canvas.style().set_property("touch-action", "none")?;
        let hand = Hand {
            canvas: canvas.clone(),
            touches: Rc::default(),
            send: Rc::new(RefCell::new(send)),
        };
        let mut listeners = Vec::new();
        let presses = [
            ("pointerdown", Press::Down),
            ("pointermove", Press::Move),
            ("pointerup", Press::Up),
            ("pointercancel", Press::Up),
            ("pointerleave", Press::Leave),
        ];
        for (name, press) in presses {
            let hand = hand.clone();
            listeners.push(Listener::new(canvas, name, move |event| {
                if let Some(event) = event.dyn_ref::<PointerEvent>() {
                    hand.hold(event, press);
                    hand.press(event, press);
                }
            })?);
        }
        listeners.push(Listener::new(canvas, "wheel", move |event| {
            if let Some(event) = event.dyn_ref::<WheelEvent>() {
                hand.turn(event);
            }
        })?);
        listeners.push(Listener::new(canvas, "contextmenu", |event: Event| {
            event.prevent_default();
        })?);
        Ok(Self {
            _listeners: listeners,
        })
    }
}

impl Hand {
    fn hold(&self, event: &PointerEvent, press: Press) {
        if press != Press::Down {
            return;
        }
        let held = self.canvas.set_pointer_capture(event.pointer_id());
        debug_assert!(held.is_ok(), "A pointer that is down can be held");
    }
}
