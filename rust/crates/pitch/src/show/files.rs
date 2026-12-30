use alloc::{boxed::Box, rc::Rc, string::String, vec::Vec};
use core::pin::Pin;

use domain::json::Json;

use crate::{
    stage::{Filter, Page},
    tasks::Moment,
};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Missing;

pub type Arrival<T> = Pin<Box<dyn Future<Output = Result<T, Missing>>>>;

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct PaintJob {
    pub look: String,
    pub files: Vec<String>,
    pub extras: Vec<String>,
}

pub struct Painted {
    pub pages: Vec<Page>,
    pub shown: Vec<Moment>,
    pub names: String,
    pub rects: Vec<i32>,
}

pub trait Files {
    fn json(&self, path: &str) -> Arrival<Json>;

    fn bytes(&self, path: &str) -> Arrival<Rc<[u8]>>;

    fn picture(&self, path: &str, filter: Filter) -> Arrival<Page>;

    fn pixels(&self, page: Page, rgba: &[u8]) -> Moment;

    fn paint(&self, _job: &PaintJob) -> Option<Arrival<Painted>> {
        None
    }

    fn restored(&self) -> Moment {
        Moment::new()
    }
}
