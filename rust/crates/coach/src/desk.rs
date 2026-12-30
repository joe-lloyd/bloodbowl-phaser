use alloc::{boxed::Box, rc::Rc};
use core::{
    cell::{Cell, RefCell},
    ops::RangeInclusive,
};

use domain::{square::Square, variants::Format};

use crate::{
    board_memo::Drawer,
    cells::{Cells, Key, Rows, key},
    found_route::NodeId,
};

#[derive(Clone)]
pub struct Ground {
    pub format: Format,
    pub open: Rows,
    pub fenced: Rows,
    pub memo: Drawer,
}

fn fenced_cells(format: &Format) -> Rows {
    let mut fenced = Rows::default();
    for barricade in format.layout.barricades {
        for y in barricade.rows.min..=barricade.rows.max {
            fenced.insert(key(Square::new(barricade.after_column, y)));
            fenced.insert(key(Square::new(barricade.after_column.saturating_add(1), y)));
        }
    }
    fenced
}

impl Ground {
    fn of(format: &Format) -> Self {
        let mut open = Rows::default();
        for square in format.layout.squares().filter(|&square| format.layout.is_playable(square)) {
            open.insert(key(square));
        }
        Self { format: *format, open, fenced: fenced_cells(format), memo: Drawer::default() }
    }

    pub(crate) fn lines(&self) -> RangeInclusive<usize> {
        1..=usize::try_from(self.format.layout.rows).unwrap_or(0)
    }

    #[must_use]
    pub fn cell(&self, at: Square) -> Option<Key> {
        let (cols, rows) = (i32::from(self.format.layout.cols), i32::from(self.format.layout.rows));
        if at.x >= 0 && at.x < self.format.layout.cols {
            return (at.y >= 0 && at.y < self.format.layout.rows).then(|| key(at));
        }
        let place = at.row() * cols + at.column();
        let is_known = place >= 0 && place < cols * rows;
        is_known.then(|| key(Square::of(place.rem_euclid(cols), place.div_euclid(cols))))
    }
}

#[derive(Clone, Copy, Default)]
pub(crate) struct Arrival {
    pub(crate) chance: f64,
    pub(crate) node: NodeId,
    pub(crate) steps: u8,
}

#[derive(Default)]
pub(crate) struct Layer {
    pub(crate) best: Cells<Arrival>,
    pub(crate) front: Rows,
}

#[derive(Default)]
pub(crate) struct Scratch {
    pub(crate) now: Box<Layer>,
    pub(crate) next: Box<Layer>,
    pub(crate) later: Box<Layer>,
    pub(crate) seen: Box<Cells<Arrival>>,
}

#[derive(Default)]
pub struct Desk {
    ground: RefCell<Option<Rc<Ground>>>,
    pub(crate) scratch: RefCell<Scratch>,
    serials: Cell<u32>,
}

impl Desk {
    pub(crate) fn serial(&self, own: &Cell<u32>) -> u32 {
        if own.get() == 0 {
            self.serials.set(self.serials.get().wrapping_add(1));
            own.set(self.serials.get());
        }
        own.get()
    }

    #[must_use]
    pub fn ground(&self, format: &Format) -> Rc<Ground> {
        let mut held = self.ground.borrow_mut();
        let known = held.take().filter(|ground| ground.format == *format);
        Rc::clone(held.insert(known.unwrap_or_else(|| Rc::new(Ground::of(format)))))
    }
}
