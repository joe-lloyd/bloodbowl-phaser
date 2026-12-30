use std::rc::Rc;

use wasm_bindgen::{JsCast as _, JsValue};
use web_sys::{Element, HtmlElement, HtmlInputElement, KeyboardEvent};

use crate::listener::Listener;

const MENU: &str = "[role=\"menu\"]";
const FIELDS: [&str; 2] = ["TEXTAREA", "SELECT"];
const BUTTONS: [&str; 4] = ["button", "checkbox", "radio", "submit"];

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum KeyPress<'a> {
    Pressed(&'a str),
    Held(&'a str),
    Released(&'a str),
    AllReleased,
}

pub struct Keys {
    _listeners: [Listener; 3],
}

fn is_field(element: &HtmlElement) -> bool {
    let takes_text = |input: &HtmlInputElement| !BUTTONS.contains(&input.type_().as_str());
    element.is_content_editable()
        || FIELDS.contains(&element.tag_name().as_str())
        || element.dyn_ref().is_some_and(takes_text)
}

fn is_in_menu(element: &HtmlElement) -> bool {
    matches!(element.closest(MENU), Ok(Some(_)))
}

fn focused() -> Option<HtmlElement> {
    let document = web_sys::window()?.document()?;
    let element: Option<Element> = document.active_element();
    element?.dyn_into().ok()
}

fn press(event: &KeyboardEvent, send: &dyn Fn(KeyPress<'_>)) {
    let focused = focused();
    if event.default_prevented() || focused.as_ref().is_some_and(is_field) {
        return;
    }
    let key = event.key();
    send(KeyPress::Pressed(&key));
    if !focused.as_ref().is_some_and(is_in_menu) {
        send(KeyPress::Held(&key.to_lowercase()));
    }
}

impl Keys {
    pub fn new(send: impl Fn(KeyPress<'_>) + 'static) -> Result<Self, JsValue> {
        let window = web_sys::window().ok_or_else(|| JsValue::from_str("This is not a page"))?;
        let send: Rc<dyn Fn(KeyPress<'_>)> = Rc::new(send);
        let (pressed, released) = (Rc::clone(&send), Rc::clone(&send));
        Ok(Self {
            _listeners: [
                Listener::new(&window, "keydown", move |event| {
                    if let Some(event) = event.dyn_ref() {
                        press(event, &*pressed);
                    }
                })?,
                Listener::new(&window, "keyup", move |event| {
                    if let Some(event) = event.dyn_ref::<KeyboardEvent>() {
                        released(KeyPress::Released(&event.key().to_lowercase()));
                    }
                })?,
                Listener::new(&window, "blur", move |_| send(KeyPress::AllReleased))?,
            ],
        })
    }
}
