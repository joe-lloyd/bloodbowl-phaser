use alloc::{collections::BTreeMap, rc::Rc, vec::Vec};
use core::{
    any::{Any, TypeId},
    cell::RefCell,
};

pub trait Family: 'static {
    type Key: Ord + 'static;
    type Value: Clone + 'static;
}

struct Shelf<F: Family>(RefCell<BTreeMap<F::Key, F::Value>>);

#[derive(Default)]
pub struct Drawer(RefCell<Vec<(TypeId, Rc<dyn Any>)>>);

impl Clone for Drawer {
    fn clone(&self) -> Self {
        Self::default()
    }
}

impl Drawer {
    fn known<F: Family>(&self) -> Option<Rc<Shelf<F>>> {
        let shelves = self.0.borrow();
        let (_, shelf) = shelves.iter().find(|(family, _)| *family == TypeId::of::<F>())?;
        Rc::clone(shelf).downcast().ok()
    }

    fn shelf<F: Family>(&self) -> Rc<Shelf<F>> {
        self.known().unwrap_or_else(|| {
            let shelf = Rc::new(Shelf::<F>(RefCell::default()));
            self.0.borrow_mut().push((TypeId::of::<F>(), Rc::<Shelf<F>>::clone(&shelf)));
            shelf
        })
    }

    pub fn get_or<F: Family>(&self, key: F::Key, make: impl FnOnce() -> F::Value) -> F::Value {
        let shelf = self.shelf::<F>();
        let known = shelf.0.borrow().get(&key).cloned();
        known.unwrap_or_else(|| {
            let made = make();
            shelf.0.borrow_mut().insert(key, made.clone());
            made
        })
    }
}
