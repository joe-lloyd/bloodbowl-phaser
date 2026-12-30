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
        let drawers = self.0.borrow();
        let (_, found) = drawers
            .iter()
            .find(|(family, _)| *family == TypeId::of::<F>())?;
        Rc::clone(found).downcast().ok()
    }

    fn shelf<F: Family>(&self) -> Rc<Shelf<F>> {
        self.known().unwrap_or_else(|| {
            let fresh = Rc::new(Shelf::<F>(RefCell::default()));
            self.0
                .borrow_mut()
                .push((TypeId::of::<F>(), Rc::<Shelf<F>>::clone(&fresh)));
            fresh
        })
    }

    pub fn get_or<F: Family>(&self, key: F::Key, make: impl FnOnce() -> F::Value) -> F::Value {
        let held = self.shelf::<F>();
        let known = held.0.borrow().get(&key).cloned();
        known.unwrap_or_else(|| {
            let value = make();
            held.0.borrow_mut().insert(key, value.clone());
            value
        })
    }
}
