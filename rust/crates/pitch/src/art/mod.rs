pub mod paint;
mod palettes;
mod scale;
mod sheets;
mod stand;

pub use sheets::Sheet;

use alloc::{rc::Rc, vec::Vec};

use sheets::Easel;

use crate::show::Show;

pub struct Art {
    show: Show,
    easel: Rc<Easel>,
}

impl Art {
    #[must_use]
    pub fn new(show: &Show) -> Rc<Self> {
        Rc::new(Self {
            show: show.clone(),
            easel: Easel::new(show.stage(), show.shared_files()),
        })
    }

    pub async fn sheets(&self, wanted: Vec<Sheet>) {
        self.easel.sheets(wanted, self.show.device()).await;
    }
}
