use alloc::{
    rc::{Rc, Weak},
    vec::Vec,
};
use core::cell::{Cell, RefCell};

use domain::events::Event;

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub enum Rank {
    Venue,
    Dugouts,
    Gameplay,
    Board,
    Camera,
    Placement,
    Phases,
    Markers,
    Walls,
    Callouts,
    Flights,
    Freeze,
    CameraFollow,
    Pad,
    Handlers,
}

type Place = (Rank, u64);
type Call = Rc<dyn Fn(&Event)>;

#[derive(Default)]
pub(super) struct Ears {
    list: RefCell<Vec<(Place, Call)>>,
    last: Cell<u64>,
}

#[must_use = "Dropping this ends the subscription"]
pub struct Listening {
    ears: Weak<Ears>,
    place: Place,
}

impl Drop for Listening {
    fn drop(&mut self) {
        if let Some(ears) = self.ears.upgrade() {
            ears.forget(self.place);
        }
    }
}

impl Ears {
    pub(super) fn add(&self, rank: Rank, call: Call) -> Place {
        let place = (rank, self.last.get() + 1);
        self.last.set(place.1);
        let mut list = self.list.borrow_mut();
        let at = list.partition_point(|(known, _)| *known < place);
        list.insert(at, (place, call));
        place
    }

    pub(super) fn add_while(self: &Rc<Self>, rank: Rank, call: Call) -> Listening {
        Listening {
            ears: Rc::downgrade(self),
            place: self.add(rank, call),
        }
    }

    fn forget(&self, place: Place) {
        let forgotten: Vec<(Place, Call)> = self
            .list
            .borrow_mut()
            .extract_if(.., |(known, _)| *known == place)
            .collect();
        drop(forgotten);
    }

    fn after(&self, place: Option<Place>) -> Option<(Place, Call)> {
        let list = self.list.borrow();
        let at = place.map_or(0, |place| {
            list.partition_point(|(known, _)| *known <= place)
        });
        list.get(at).map(|(place, call)| (*place, Rc::clone(call)))
    }

    pub(super) fn tell(&self, event: &Event) {
        let mut place = None;
        while let Some((next, call)) = self.after(place) {
            call(event);
            place = Some(next);
        }
    }

    pub(super) fn clear(&self) {
        let forgotten = self.list.take();
        drop(forgotten);
    }
}

macro_rules! on {
    ($show:expr, $rank:ident, $pattern:pat => $work:expr) => {
        $show.listen(
            $crate::show::Rank::$rank,
            move |event: &domain::events::Event| {
                if let $pattern = event {
                    $work;
                }
            },
        )
    };
}

pub(crate) use on;
