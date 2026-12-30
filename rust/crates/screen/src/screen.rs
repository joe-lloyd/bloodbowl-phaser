use std::{cell::RefCell, mem, rc::Rc};

use js_sys::Uint8Array;
use pitch::{
    stage::{Frame, Page, Stage},
    tasks::Moment,
};
use wasm_bindgen::{JsCast as _, JsValue};
use web_sys::{
    HtmlCanvasElement, WebGl2RenderingContext as Gl, WebGlContextAttributes, WebGlPowerPreference,
};

use crate::{
    brush::Brush,
    listener::Listener,
    pages::{Pages, Picture},
};

struct Card {
    gl: Gl,
    pages: Pages,
    brush: Option<Brush>,
    restored: Moment,
}

pub struct Screen {
    canvas: HtmlCanvasElement,
    card: Rc<RefCell<Card>>,
    _listeners: [Listener; 2],
}

fn open(canvas: &HtmlCanvasElement) -> Result<Gl, JsValue> {
    let wishes = WebGlContextAttributes::new();
    wishes.set_alpha(false);
    wishes.set_antialias(false);
    wishes.set_depth(true);
    wishes.set_stencil(true);
    wishes.set_premultiplied_alpha(true);
    wishes.set_preserve_drawing_buffer(false);
    wishes.set_fail_if_major_performance_caveat(false);
    wishes.set_power_preference(WebGlPowerPreference::Default);
    let context = canvas.get_context_with_context_options("webgl2", &wishes)?;
    let context = context.ok_or_else(|| JsValue::from_str("WebGL2 unsupported"))?;
    Ok(context.dyn_into()?)
}

impl Card {
    fn start(&mut self) -> Result<(), JsValue> {
        self.brush = Some(Brush::new(&self.gl)?);
        self.pages.begin(&self.gl)
    }

    fn restore(&mut self) -> Result<Moment, JsValue> {
        self.start()?;
        Ok(mem::take(&mut self.restored))
    }

    fn serve(&mut self, stage: &Stage) -> Result<(), JsValue> {
        for request in stage.take_text_requests() {
            self.pages.write(&self.gl, request)?;
        }
        for page in stage.take_released_pages() {
            self.pages.release(&self.gl, page);
        }
        self.pages.pump(&self.gl)
    }

    fn draw(&mut self, frame: &Frame, size: (i32, i32)) {
        let Self {
            gl, pages, brush, ..
        } = self;
        let Some(brush) = brush else {
            return;
        };
        brush.begin(gl, frame, size);
        for call in &frame.calls {
            pages.bind(gl, call.page);
            Brush::draw(gl, call, size.1);
        }
    }
}

impl Screen {
    pub fn new(
        canvas: &HtmlCanvasElement,
        stage: &Stage,
        wake: impl Fn() + 'static,
    ) -> Result<Self, JsValue> {
        let card = Rc::new(RefCell::new(Card {
            gl: open(canvas)?,
            pages: Pages::default(),
            brush: None,
            restored: Moment::new(),
        }));
        card.borrow_mut().start()?;
        let (losing, restoring) = (Rc::clone(&card), Rc::clone(&card));
        let stage = stage.clone();
        let lost = Listener::new(canvas, "webglcontextlost", move |event| {
            event.prevent_default();
            losing.borrow_mut().brush = None;
        })?;
        let restored = Listener::new(canvas, "webglcontextrestored", move |_| {
            let restored = restoring.borrow_mut().restore();
            if let Ok(moment) = restored {
                stage.redraw();
                moment.fire();
                wake();
            }
        })?;
        Ok(Self {
            canvas: canvas.clone(),
            card,
            _listeners: [lost, restored],
        })
    }

    pub fn show_picture(&self, page: Page, picture: Picture) -> Result<(), JsValue> {
        let Card { gl, pages, .. } = &mut *self.card.borrow_mut();
        pages.show(gl, page, picture)
    }

    #[must_use]
    pub fn stream_pixels(&self, page: Page, pixels: Uint8Array) -> Moment {
        self.card.borrow_mut().pages.stream(page, pixels)
    }

    #[must_use]
    pub fn restored(&self) -> Moment {
        self.card.borrow().restored.clone()
    }

    pub fn show(&self, stage: &Stage) -> Result<bool, JsValue> {
        let card = &mut *self.card.borrow_mut();
        if card.brush.is_none() {
            return Ok(false);
        }
        card.serve(stage)?;
        let Some(frame) = stage.frame() else {
            return Ok(false);
        };
        let (width, height) = (self.canvas.width(), self.canvas.height());
        card.draw(&frame, (width.cast_signed(), height.cast_signed()));
        Ok(true)
    }
}
