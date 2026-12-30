use alloc::{boxed::Box, rc::Rc};
use core::pin::Pin;

use domain::json::Json;

use crate::{
    stage::{Filter, Page},
    tasks::Moment,
};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Missing;

pub type Arrival<T> = Pin<Box<dyn Future<Output = Result<T, Missing>>>>;

pub trait Files {
    fn json(&self, path: &str) -> Arrival<Json>;

    fn bytes(&self, path: &str) -> Arrival<Rc<[u8]>>;

    fn picture(&self, path: &str, filter: Filter) -> Arrival<Page>;

    fn pixels(&self, page: Page, rgba: &[u8]) -> Moment;
}
