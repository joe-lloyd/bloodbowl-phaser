use alloc::{boxed::Box, rc::Rc, vec::Vec};
use core::cell::{Cell, OnceCell};

use domain::{ids::PlayerId, state::words::Action};

use crate::desk::Desk;

#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct ListedActions(Vec<(PlayerId, Vec<Action>)>);

impl ListedActions {
    pub fn add(&mut self, player: PlayerId, action: Action) {
        match self.0.iter_mut().find(|(listed, _)| *listed == player) {
            Some((_, actions)) if actions.contains(&action) => {}
            Some((_, actions)) => actions.push(action),
            None => self.0.push((player, Vec::from([action]))),
        }
    }

    #[must_use]
    pub fn get(&self, player: PlayerId) -> Option<&[Action]> {
        self.0
            .iter()
            .find(|(listed, _)| *listed == player)
            .map(|(_, actions)| actions.as_slice())
    }

    #[must_use]
    pub const fn len(&self) -> usize {
        self.0.len()
    }

    #[must_use]
    pub const fn is_empty(&self) -> bool {
        self.0.is_empty()
    }
}

impl FromIterator<(PlayerId, Vec<Action>)> for ListedActions {
    fn from_iter<I: IntoIterator<Item = (PlayerId, Vec<Action>)>>(listed: I) -> Self {
        Self(listed.into_iter().collect())
    }
}

type Make<'a> = Box<dyn Fn() -> Available<'a> + 'a>;

enum List<'a> {
    Listed(ListedActions),
    Later {
        made: OnceCell<Available<'a>>,
        make: Make<'a>,
    },
    With {
        others: Available<'a>,
        own: PlayerId,
        actions: Vec<Action>,
    },
    Without {
        others: Available<'a>,
        left: PlayerId,
    },
}

struct Held<'a> {
    list: List<'a>,
    serial: Cell<u32>,
}

#[derive(Clone)]
pub struct Available<'a>(Rc<Held<'a>>);

impl From<ListedActions> for Available<'_> {
    fn from(listed: ListedActions) -> Self {
        Self::holding(List::Listed(listed))
    }
}

impl<'a> Available<'a> {
    fn holding(list: List<'a>) -> Self {
        Self(Rc::new(Held {
            list,
            serial: Cell::new(0),
        }))
    }

    #[must_use]
    pub fn later(make: impl Fn() -> Self + 'a) -> Self {
        Self::holding(List::Later {
            made: OnceCell::new(),
            make: Box::new(make),
        })
    }

    #[must_use]
    pub fn with(&self, own: PlayerId, actions: Vec<Action>) -> Self {
        Self::holding(List::With {
            others: self.clone(),
            own,
            actions,
        })
    }

    #[must_use]
    pub fn without(&self, left: PlayerId) -> Self {
        Self::holding(List::Without {
            others: self.clone(),
            left,
        })
    }

    #[must_use]
    pub fn get(&self, player: PlayerId) -> Option<&[Action]> {
        match &self.0.list {
            List::Listed(listed) => listed.get(player),
            List::Later { made, make } => made.get_or_init(make).get(player),
            List::With { own, actions, .. } if *own == player => Some(actions),
            List::Without { left, .. } if *left == player => None,
            List::With { others, .. } | List::Without { others, .. } => others.get(player),
        }
    }

    #[must_use]
    pub fn has(&self, player: PlayerId) -> bool {
        self.get(player).is_some()
    }

    #[must_use]
    pub fn allows(&self, player: PlayerId, action: Action) -> bool {
        self.get(player)
            .is_some_and(|actions| actions.contains(&action))
    }

    #[must_use]
    pub fn serial(&self, desk: &Desk) -> u32 {
        desk.serial(&self.0.serial)
    }
}
