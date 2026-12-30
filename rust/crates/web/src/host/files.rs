use std::{
    cell::{OnceCell, RefCell},
    rc::Rc,
};

use boundary::parse;
use domain::json::Json;
use js_sys::{Promise, Uint8Array};
use pitch::{
    show::{Arrival, Files, Missing},
    stage::{Filter, Page, Stage},
    tasks::Moment,
};
use screen::{Picture, Screen};
use wasm_bindgen::{JsCast as _, JsValue};
use web_sys::{Blob, ImageBitmap, Response};

use super::arrival::Answered;

pub(super) type Wake = Rc<dyn Fn()>;

pub(super) struct Depot {
    pub(super) stage: Stage,
    pub(super) screen: OnceCell<Rc<Screen>>,
    pub(super) wake: RefCell<Wake>,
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

    async fn show(&self, path: &str, filter: Filter) -> Result<Page, JsValue> {
        let blob: Blob = self.fetch(path, Response::blob).await?.dyn_into()?;
        let window = web_sys::window().ok_or(JsValue::NULL)?;
        let bitmap = self.answer(window.create_image_bitmap_with_blob(&blob));
        let bitmap: ImageBitmap = bitmap.await?.dyn_into()?;
        let Depot { stage, screen, .. } = &*self.0;
        let screen = screen.get().ok_or(JsValue::NULL)?;
        let page = stage.new_page((bitmap.width(), bitmap.height()), filter);
        screen.show_picture(page, Picture::Bitmap(bitmap))?;
        Ok(page)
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
}
