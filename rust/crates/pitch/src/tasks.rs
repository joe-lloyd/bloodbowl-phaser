use alloc::{boxed::Box, rc::Rc, sync::Arc, task::Wake, vec::Vec};
use core::{
    cell::{Cell, RefCell},
    pin::Pin,
    sync::atomic::{AtomicBool, Ordering},
    task::{Context, Poll, Waker},
};

type Work = Pin<Box<dyn Future<Output = ()>>>;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Stopped;

pub trait Outcome {}

impl Outcome for () {}

impl Outcome for ! {}

impl Outcome for Result<(), Stopped> {}

pub(crate) struct Signal<T> {
    value: Cell<Option<T>>,
    waiting: RefCell<Vec<Waker>>,
}

impl<T> Default for Signal<T> {
    fn default() -> Self {
        Self {
            value: Cell::new(None),
            waiting: RefCell::default(),
        }
    }
}

impl<T: Copy> Signal<T> {
    pub(crate) fn value(&self) -> Option<T> {
        self.value.get()
    }

    pub(crate) fn give(&self, value: T) {
        if self.value.get().is_some() {
            return;
        }
        self.value.set(Some(value));
        for waker in self.waiting.take() {
            waker.wake();
        }
    }

    pub(crate) fn wait(&self, waker: &Waker) -> Poll<T> {
        if let Some(value) = self.value.get() {
            return Poll::Ready(value);
        }
        let mut waiting = self.waiting.borrow_mut();
        if !waiting.iter().any(|known| known.will_wake(waker)) {
            waiting.push(waker.clone());
        }
        Poll::Pending
    }
}

#[derive(Clone, Default)]
pub struct Moment(Rc<Signal<()>>);

impl Moment {
    #[must_use]
    pub fn new() -> Self {
        Self::default()
    }

    pub fn fire(&self) {
        self.0.give(());
    }

    #[must_use]
    pub fn has_passed(&self) -> bool {
        self.0.value().is_some()
    }

    pub(crate) fn is_wanted(&self) -> bool {
        Rc::strong_count(&self.0) > 1
    }
}

impl Future for Moment {
    type Output = ();

    fn poll(self: Pin<&mut Self>, context: &mut Context<'_>) -> Poll<()> {
        self.0.wait(context.waker())
    }
}

struct Bell(AtomicBool);

impl Wake for Bell {
    fn wake(self: Arc<Self>) {
        self.0.store(true, Ordering::Relaxed);
    }
}

struct Slot {
    id: u64,
    work: Option<Work>,
    bell: Arc<Bell>,
    end: Moment,
}

#[derive(Default)]
struct List {
    slots: Vec<Slot>,
    last_id: u64,
}

#[derive(Clone, Default)]
pub(crate) struct Tasks(Rc<RefCell<List>>);

#[derive(Clone)]
pub struct Task {
    id: u64,
    end: Moment,
    tasks: Tasks,
}

impl Task {
    pub fn cancel(&self) {
        let slot = self.tasks.take_slot(self.id);
        self.end.fire();
        drop(slot);
    }

    #[must_use]
    pub fn has_ended(&self) -> bool {
        self.end.has_passed()
    }
}

impl Future for Task {
    type Output = ();

    fn poll(self: Pin<&mut Self>, context: &mut Context<'_>) -> Poll<()> {
        self.end.0.wait(context.waker())
    }
}

struct Turn {
    id: u64,
    work: Work,
    bell: Arc<Bell>,
}

impl Tasks {
    pub(crate) fn spawn(&self, work: impl Future<Output: Outcome> + 'static) -> Task {
        let end = Moment::new();
        let bell = Arc::new(Bell(AtomicBool::new(false)));
        let mut list = self.0.borrow_mut();
        list.last_id += 1;
        let id = list.last_id;
        list.slots.push(Slot {
            id,
            work: None,
            bell: Arc::clone(&bell),
            end: end.clone(),
        });
        drop(list);
        self.poll(Turn {
            id,
            work: Box::pin(async {
                work.await;
            }),
            bell,
        });
        Task {
            id,
            end,
            tasks: self.clone(),
        }
    }

    pub(crate) fn run(&self) {
        while let Some(turn) = self.next_turn() {
            self.poll(turn);
        }
    }

    pub(crate) fn is_resting(&self) -> bool {
        let is_rung = |slot: &Slot| slot.bell.0.load(Ordering::Relaxed);
        !self.0.borrow().slots.iter().any(is_rung)
    }

    pub(crate) fn clear(&self) {
        let slots = core::mem::take(&mut self.0.borrow_mut().slots);
        for slot in &slots {
            slot.end.fire();
        }
    }

    fn take_slot(&self, id: u64) -> Option<Slot> {
        let slots = &mut self.0.borrow_mut().slots;
        let index = slots.iter().position(|slot| slot.id == id)?;
        Some(slots.remove(index))
    }

    fn next_turn(&self) -> Option<Turn> {
        self.0.borrow_mut().slots.iter_mut().find_map(|slot| {
            if slot.work.is_none() || !slot.bell.0.swap(false, Ordering::Relaxed) {
                return None;
            }
            Some(Turn {
                id: slot.id,
                work: slot.work.take()?,
                bell: Arc::clone(&slot.bell),
            })
        })
    }

    fn poll(&self, turn: Turn) {
        let Turn { id, mut work, bell } = turn;
        let waker = Waker::from(bell);
        let is_over = work
            .as_mut()
            .poll(&mut Context::from_waker(&waker))
            .is_ready();
        if is_over {
            if let Some(slot) = self.take_slot(id) {
                slot.end.fire();
            }
            return;
        }
        let mut list = self.0.borrow_mut();
        if let Some(slot) = list.slots.iter_mut().find(|slot| slot.id == id) {
            slot.work = Some(work);
        }
    }
}
