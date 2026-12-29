use std::{cell::RefCell, collections::BTreeMap};

use pitch::stage::{Font, FontHeight, Fonts, Weight};
use wasm_bindgen::{JsCast as _, JsValue};
use web_sys::{CanvasRenderingContext2d, HtmlCanvasElement};

const TALL_AND_DEEP_LETTERS: &str = "|M\u{c3}\u{2030}qgy";

pub struct CanvasFonts {
    context: CanvasRenderingContext2d,
    heights: RefCell<BTreeMap<String, FontHeight>>,
}

pub(crate) fn css_font(font: &Font) -> String {
    let weight = match font.weight {
        Weight::Normal => "",
        Weight::Bold => "bold ",
    };
    format!("{weight}{}px {}", font.size, font.family)
}

pub(crate) fn new_canvas() -> Result<(HtmlCanvasElement, CanvasRenderingContext2d), JsValue> {
    let document = web_sys::window().and_then(|window| window.document());
    let document = document.ok_or_else(|| JsValue::from_str("This is not a page"))?;
    let canvas: HtmlCanvasElement = document.create_element("canvas")?.dyn_into()?;
    let context = canvas.get_context("2d")?;
    let context = context.ok_or_else(|| JsValue::from_str("The browser has no 2D canvas"))?;
    Ok((canvas, context.dyn_into()?))
}

impl CanvasFonts {
    pub fn new() -> Result<Self, JsValue> {
        let (_, context) = new_canvas()?;
        Ok(Self {
            context,
            heights: RefCell::default(),
        })
    }
}

impl Fonts for CanvasFonts {
    fn height(&self, font: &Font) -> FontHeight {
        let css = css_font(font);
        if let Some(known) = self.heights.borrow().get(&css) {
            return *known;
        }
        self.context.set_font(&css);
        let found = self.context.measure_text(TALL_AND_DEEP_LETTERS).map_or(
            FontHeight {
                ascent: font.size,
                descent: 0.0,
            },
            |size| FontHeight {
                ascent: size.actual_bounding_box_ascent(),
                descent: size.actual_bounding_box_descent(),
            },
        );
        self.heights.borrow_mut().insert(css, found);
        found
    }

    fn width(&self, font: &Font, text: &str) -> f64 {
        self.context.set_font(&css_font(font));
        self.context
            .measure_text(text)
            .map_or(0.0, |size| size.width())
    }
}
