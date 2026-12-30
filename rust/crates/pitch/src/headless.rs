use crate::{
    show::{Arrival, Files, Missing},
    stage::{Filter, Font, FontHeight, Fonts, Page},
    tasks::Moment,
};
use alloc::{boxed::Box, rc::Rc};
use domain::json::Json;

pub struct NoLetters;

impl Fonts for NoLetters {
    fn height(&self, _font: &Font) -> FontHeight {
        FontHeight {
            ascent: 0.0,
            descent: 0.0,
        }
    }

    fn width(&self, _font: &Font, _text: &str) -> f64 {
        0.0
    }
}

pub struct NoFiles;

fn missing<T: 'static>() -> Arrival<T> {
    Box::pin(async { Err(Missing) })
}

impl Files for NoFiles {
    fn json(&self, _path: &str) -> Arrival<Json> {
        missing()
    }

    fn bytes(&self, _path: &str) -> Arrival<Rc<[u8]>> {
        missing()
    }

    fn picture(&self, _path: &str, _filter: Filter) -> Arrival<Page> {
        missing()
    }

    fn pixels(&self, _page: Page, _rgba: &[u8]) -> Moment {
        Moment::new()
    }
}
