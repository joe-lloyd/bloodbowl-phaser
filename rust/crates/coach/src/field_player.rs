use alloc::rc::Rc;
use core::{borrow::Borrow, cell::Cell, ops::Deref};

use domain::{square::Square, state::player::Player};

struct Held {
    player: Player,
    serial: Cell<u32>,
}

#[derive(Clone)]
pub struct FieldPlayer {
    pub at: Square,
    held: Rc<Held>,
}

impl Deref for FieldPlayer {
    type Target = Player;

    fn deref(&self) -> &Player {
        &self.held.player
    }
}

impl Borrow<Player> for FieldPlayer {
    fn borrow(&self) -> &Player {
        &self.held.player
    }
}

impl FieldPlayer {
    #[must_use]
    pub fn of(player: &Player) -> Option<Self> {
        player.at.map(|at| Self::holding(player.clone(), at))
    }

    fn holding(mut player: Player, at: Square) -> Self {
        player.now.at = Some(at);
        Self {
            at,
            held: Rc::new(Held {
                player,
                serial: Cell::new(0),
            }),
        }
    }

    #[must_use]
    pub fn moved(&self, at: Square) -> Self {
        Self::holding(self.held.player.clone(), at)
    }

    #[must_use]
    pub fn changed(&self, change: impl FnOnce(&mut Player)) -> Self {
        let mut player = self.held.player.clone();
        change(&mut player);
        let at = player.at.unwrap_or(self.at);
        Self::holding(player, at)
    }

    #[must_use]
    pub fn is_same(&self, other: &Self) -> bool {
        Rc::ptr_eq(&self.held, &other.held)
    }

    pub(crate) fn own_serial(&self) -> &Cell<u32> {
        &self.held.serial
    }
}
