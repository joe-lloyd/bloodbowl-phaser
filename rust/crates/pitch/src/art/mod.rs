pub mod paint;
mod palettes;
mod scale;
mod sheets;
mod stand;

pub use sheets::Sheet;

use alloc::rc::Rc;

use crate::show::Show;

pub struct Art {
    show: Show,
}

impl Art {
    #[must_use]
    pub fn new(show: &Show) -> Rc<Self> {
        Rc::new(Self { show: show.clone() })
    }
}
