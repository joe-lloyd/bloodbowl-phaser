use std::{
    cell::{OnceCell, RefCell},
    rc::Rc,
};

use boundary::parse;
use domain::json::Json;
use js_sys::{Array, Int32Array, Promise, Uint8Array};
use pitch::{
    maths::whole,
    show::{Arrival, Files, Missing, PaintJob, Painted},
    stage::{Filter, Page, Stage},
    tasks::Moment,
};
use screen::Screen;
use wasm_bindgen::{JsCast as _, JsValue};
use web_sys::{Blob, ImageBitmap, Response};

use super::{
    arrival::Answered,
    painters::{Painters, Wake},
};

pub(super) struct Depot {
    pub(super) stage: Stage,
    pub(super) screen: OnceCell<Rc<Screen>>,
    pub(super) wake: RefCell<Wake>,
    pub(super) painters: Painters,
    pub(super) pictures: RefCell<Pictures>,
}

#[derive(Default)]
pub(super) struct Pictures {
    known: Vec<(Page, String)>,
    is_watched: bool,
}

#[derive(Clone)]
pub(super) struct Shelf(pub(super) Rc<Depot>);

type Body = fn(&Response) -> Result<Promise, JsValue>;

impl Shelf {
    async fn answer(&self, promise: Result<Promise, JsValue>) -> Result<JsValue, JsValue> {
        let wake = Rc::clone(&self.0.wake.borrow());
        Answered::new(&promise?, &wake).await
    }

    async fn fetch(&self, path: &str, body: Body) -> Result<JsValue, JsValue> {
        let window = web_sys::window().ok_or(JsValue::NULL)?;
        let response: Response = self
            .answer(Ok(window.fetch_with_str(path)))
            .await?
            .dyn_into()?;
        if !response.ok() {
            return Err(JsValue::NULL);
        }
        self.answer(body(&response)).await
    }

    async fn bitmap(&self, path: &str) -> Result<ImageBitmap, JsValue> {
        let blob: Blob = self.fetch(path, Response::blob).await?.dyn_into()?;
        let window = web_sys::window().ok_or(JsValue::NULL)?;
        let bitmap = self.answer(window.create_image_bitmap_with_blob(&blob));
        bitmap.await?.dyn_into()
    }

    async fn show(&self, path: &str, filter: Filter) -> Result<Page, JsValue> {
        let bitmap = self.bitmap(path).await?;
        let screen = self.0.screen.get().ok_or(JsValue::NULL)?;
        let size = (bitmap.width(), bitmap.height());
        let page = self.0.stage.new_page(size, filter);
        screen.show_picture(page, &bitmap)?;
        bitmap.close();
        self.remember(screen, page, path);
        Ok(page)
    }

    fn remember(&self, screen: &Rc<Screen>, page: Page, path: &str) {
        let mut pictures = self.0.pictures.borrow_mut();
        pictures.known.retain(|(page, _)| screen.holds(*page));
        pictures.known.push((page, path.to_owned()));
        if !std::mem::replace(&mut pictures.is_watched, true) {
            let watch = self.clone().show_what_was_lost(Rc::clone(screen));
            self.0.stage.spawn(watch);
        }
    }

    async fn show_what_was_lost(self, screen: Rc<Screen>) -> ! {
        let mut restored = screen.restored();
        loop {
            restored.await;
            restored = screen.restored();
            let known = self.0.pictures.borrow().known.clone();
            for (page, path) in known.into_iter().filter(|(page, _)| screen.holds(*page)) {
                if let Ok(bitmap) = self.bitmap(&path).await
                    && screen.holds(page)
                {
                    let shown = screen.show_picture(page, &bitmap);
                    debug_assert!(shown.is_ok(), "The card takes a picture again");
                    bitmap.close();
                    self.0.stage.redraw();
                }
            }
        }
    }

    fn put_up(&self, answer: &JsValue) -> Option<Painted> {
        let screen = self.0.screen.get()?;
        let parts: &Array = answer.dyn_ref()?;
        let side = |value: &JsValue| u32::try_from(whole(value.as_f64()?)).ok();
        let width = side(&parts.get(0))?;
        let (heights, pixels) = (Array::from(&parts.get(1)), Array::from(&parts.get(2)));
        let (mut pages, mut shown) = (Vec::new(), Vec::new());
        for (height, pixels) in heights.iter().zip(pixels.iter()) {
            let dimensions = (width, side(&height)?);
            let page = self.0.stage.new_page(dimensions, Filter::Linear);
            shown.push(screen.stream_pixels(page, pixels.dyn_into().ok()?));
            pages.push(page);
        }
        let rects: Int32Array = parts.get(4).dyn_into().ok()?;
        Some(Painted {
            pages,
            shown,
            names: parts.get(3).as_string()?,
            rects: rects.to_vec(),
        })
    }
}

fn found<T>(result: Result<T, JsValue>) -> Result<T, Missing> {
    result.map_err(|reason| {
        drop(reason);
        Missing
    })
}

impl Files for Shelf {
    fn json(&self, path: &str) -> Arrival<Json> {
        let (depot, wanted) = (self.clone(), path.to_owned());
        Box::pin(async move {
            let text = found(depot.fetch(&wanted, Response::text).await)?;
            let text = text.as_string().ok_or(Missing)?;
            parse(&text).ok().ok_or(Missing)
        })
    }

    fn bytes(&self, path: &str) -> Arrival<Rc<[u8]>> {
        let (depot, wanted) = (self.clone(), path.to_owned());
        Box::pin(async move {
            let buffer = found(depot.fetch(&wanted, Response::array_buffer).await)?;
            Ok(Uint8Array::new(&buffer).to_vec().into())
        })
    }

    fn picture(&self, path: &str, filter: Filter) -> Arrival<Page> {
        let (depot, wanted) = (self.clone(), path.to_owned());
        Box::pin(async move { found(depot.show(&wanted, filter).await) })
    }

    fn pixels(&self, page: Page, rgba: &[u8]) -> Moment {
        let pixels = Uint8Array::from(rgba);
        self.0
            .screen
            .get()
            .map_or_else(Moment::new, |screen| screen.stream_pixels(page, pixels))
    }
    fn paint(&self, job: &PaintJob) -> Option<Arrival<Painted>> {
        let wake = Rc::clone(&self.0.wake.borrow());
        let reply = self.0.painters.order(job, wake)?;
        let depot = self.clone();
        Some(Box::pin(async move {
            reply.arrived.clone().await;
            depot.put_up(&reply.take()).ok_or(Missing)
        }))
    }

    fn restored(&self) -> Moment {
        let screen = self.0.screen.get();
        screen.map_or_else(Moment::new, |screen| screen.restored())
    }
}
