use alloc::{borrow::ToOwned as _, collections::BTreeSet, rc::Rc, string::String, vec::Vec};
use core::cell::RefCell;

type Keys = Rc<dyn Fn(&str)>;

#[derive(Default)]
pub(super) struct Keyboard {
    calls: RefCell<Vec<Keys>>,
    held: RefCell<BTreeSet<String>>,
}

impl Keyboard {
    pub(super) fn listen(&self, call: Keys) {
        self.calls.borrow_mut().push(call);
    }

    pub(super) fn press(&self, key: &str) {
        for call in self.calls.borrow().clone() {
            call(key);
        }
    }

    pub(super) fn hold(&self, key: &str) {
        self.held.borrow_mut().insert(key.to_owned());
    }

    pub(super) fn let_go(&self, key: &str) {
        self.held.borrow_mut().remove(key);
    }

    pub(super) fn let_go_of_all(&self) {
        self.held.borrow_mut().clear();
    }

    pub(super) fn is_held(&self, key: &str) -> bool {
        self.held.borrow().contains(key)
    }

    pub(super) fn is_resting(&self) -> bool {
        self.held.borrow().is_empty()
    }

    pub(super) fn clear(&self) {
        self.calls.borrow_mut().clear();
        self.let_go_of_all();
    }
}
