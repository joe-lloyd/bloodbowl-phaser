use alloc::{
    boxed::Box,
    collections::BTreeMap,
    rc::{Rc, Weak},
    vec::Vec,
};
use core::cell::{Cell, RefCell};

use domain::{
    ids::{PlayerId, TeamId},
    rules::player_location::{PlayerBox, player_box_of},
    square::Square,
    state::player::Player,
    variants::Heading,
};

use super::{
    bench::Bench,
    cast::Cast,
    dugouts::{Dugouts, TakeOff},
    sprite::{PlayerSprite, Stance},
};
use crate::{
    art::Art,
    figures::Facing,
    ground::Pitch,
    playback::Drawing,
    show::Show,
    stage::{Node, Point},
    tasks::Task,
};

const SELECTED: u32 = 0x00ff_ff00;

pub struct Players {
    pub(super) show: Show,
    pub(super) pitch: Rc<Pitch>,
    pub(super) cast: Rc<Cast>,
    sprites: RefCell<BTreeMap<PlayerId, Rc<PlayerSprite>>>,
    dugouts: RefCell<Weak<dyn Dugouts>>,
    raised: Cell<Option<PlayerId>>,
    remote: Cell<Option<PlayerId>>,
}

const fn facing_of(heading: Heading) -> Facing {
    match heading {
        Heading::Right => Facing::E,
        Heading::Left => Facing::W,
        Heading::Down => Facing::S,
        Heading::Up => Facing::N,
    }
}

fn all_of(motions: Vec<Drawing>) -> Drawing {
    Box::pin(async move {
        for motion in motions {
            motion.await;
        }
    })
}

impl Players {
    pub(super) fn gather(show: &Show, art: &Rc<Art>, pitch: &Rc<Pitch>) -> Rc<Self> {
        let cast = Cast::new(show, art);
        let bench: Rc<dyn Dugouts> = Bench::new(show, pitch, &cast);
        Rc::new(Self {
            show: show.clone(),
            pitch: Rc::clone(pitch),
            cast,
            sprites: RefCell::default(),
            dugouts: RefCell::new(Rc::downgrade(&bench)),
            raised: Cell::default(),
            remote: Cell::default(),
        })
    }

    pub fn set_dugouts(&self, dugouts: &Rc<dyn Dugouts>) {
        self.dugouts.replace(Rc::downgrade(dugouts));
    }

    fn tell_dugouts(&self, tell: impl FnOnce(&dyn Dugouts)) {
        let dugouts = self.dugouts.borrow().upgrade();
        if let Some(dugouts) = dugouts {
            tell(dugouts.as_ref());
        }
    }

    #[must_use]
    pub fn sprite(&self, player: PlayerId) -> Option<Rc<PlayerSprite>> {
        self.sprites.borrow().get(&player).cloned()
    }

    #[must_use]
    pub fn sprites(&self) -> Vec<Rc<PlayerSprite>> {
        self.sprites.borrow().values().cloned().collect()
    }

    #[must_use]
    pub fn player_of(&self, node: Node) -> Option<PlayerId> {
        self.cast.sprite_of(node).map(|sprite| sprite.id())
    }

    fn home_facing(&self, team: TeamId) -> Facing {
        let frame = self.show.seen().frame(team);
        frame.map_or(Facing::E, |frame| facing_of(frame.heading))
    }

    fn place_player_sprite(&self, player: &Player, square: Square) {
        let at = self.pitch.get_pixel_position(square);
        if let Some(sprite) = self.sprite(player.id) {
            if !sprite.is_moving() {
                sprite.set_position(at);
            }
            sprite.set_visible(true);
            return;
        }
        let facing = self.home_facing(player.team);
        let sprite = self.cast.enter(player, Stance { at, facing });
        self.sprites.borrow_mut().insert(player.id, sprite);
    }

    pub fn place_players_on_pitch(&self) {
        for player in self.show.seen().everyone() {
            if let Some(square) = player.at {
                self.place_player_sprite(player, square);
            } else if let Some(sprite) = self.sprite(player.id) {
                sprite.set_visible(false);
            }
        }
    }

    pub fn refresh_dugouts(&self) {
        self.tell_dugouts(|dugouts| dugouts.refresh());
        self.place_players_on_pitch();
    }

    pub fn sync_player_statuses(&self) {
        let game = self.show.seen();
        for (id, sprite) in &*self.sprites.borrow() {
            if game.find(*id).is_some_and(|player| player.at.is_some()) {
                sprite.update_status();
            } else {
                sprite.set_visible(false);
            }
        }
    }

    pub fn reconcile_board(&self) {
        self.place_players_on_pitch();
        let game = self.show.seen();
        for (id, sprite) in &*self.sprites.borrow() {
            let Some(player) = game.find(*id) else {
                continue;
            };
            let square = player.at.filter(|_| is_on_pitch(player));
            let Some(square) = square else {
                sprite.take_off();
                sprite.set_carrying_ball(false);
                continue;
            };
            sprite.set_position(self.pitch.get_pixel_position(square));
            sprite.update_status();
            sprite.set_activated(game.turn.activated.contains(id));
        }
        self.tell_dugouts(|dugouts| dugouts.refresh());
    }

    pub(super) fn settle_player(&self, id: PlayerId, settled: Task) {
        let game = self.show.seen();
        let (Some(player), Some(sprite)) = (game.find(id), self.sprite(id)) else {
            return;
        };
        if is_on_pitch(player) {
            sprite.update_status();
            return;
        }
        let gone: Rc<Cell<Option<TakeOff>>> = Rc::default();
        let (left, was_seen) = (Rc::clone(&gone), sprite.is_visible());
        let departure = self.show.stage().spawn(async move {
            if was_seen {
                settled.await;
            }
            let lying = sprite.take_off();
            sprite.set_carrying_ball(false);
            let at = sprite.position();
            left.set(Some(TakeOff { at, lying }));
        });
        if was_seen {
            let leaving = Box::pin(async move {
                departure.await;
                gone.get()
            });
            self.tell_dugouts(|dugouts| dugouts.arrive_from(id, leaving));
        }
        self.tell_dugouts(|dugouts| dugouts.refresh());
    }

    pub fn raise_player_at(&self, at: Point) {
        let square = self.pitch.world_to_grid(at);
        let hovered = self.sprites_on(square);
        let hovered = hovered.into_iter().find(|sprite| sprite.is_visible());
        let id = hovered.as_ref().map(|sprite| sprite.id());
        let before = self.raised.replace(id);
        if before == id {
            return;
        }
        if let Some(sprite) = before.and_then(|before| self.sprite(before)) {
            sprite.set_raised(false);
        }
        if let Some(sprite) = hovered {
            sprite.set_raised(true);
        }
    }

    pub fn highlight_player(&self, player: PlayerId, color: u32) {
        for sprite in self.cast.sprites() {
            if sprite.id() == player {
                sprite.highlight(color);
            }
        }
    }

    pub fn unhighlight_player(&self, player: PlayerId) {
        for sprite in self.cast.sprites() {
            if sprite.id() == player {
                sprite.unhighlight();
            }
        }
    }

    pub fn highlight(&self, lit: Option<PlayerId>) {
        for sprite in self.cast.sprites() {
            self.unhighlight_player(sprite.id());
        }
        if let Some(player) = lit {
            self.highlight_player(player, SELECTED);
        }
    }

    pub fn set_remote_selection(&self, player: Option<PlayerId>) {
        let before = self.remote.replace(player);
        let select = |player: Option<PlayerId>, is_selected: bool| {
            if let Some(sprite) = player.and_then(|player| self.sprite(player)) {
                sprite.set_remote_selected(is_selected);
            }
        };
        select(before.filter(|before| Some(*before) != player), false);
        select(player, true);
    }

    pub fn mark_carriers(&self, carriers: &[PlayerId]) {
        for sprite in self.sprites() {
            sprite.set_carrying_ball(carriers.contains(&sprite.id()));
        }
    }

    #[must_use]
    pub fn sprites_on(&self, square: Square) -> Vec<Rc<PlayerSprite>> {
        let game = self.show.seen();
        let is_there = |id| game.find(id).and_then(|player| player.at) == Some(square);
        let mut sprites = self.sprites();
        sprites.retain(|sprite| is_there(sprite.id()));
        sprites
    }

    #[must_use]
    pub fn settled_on(&self, square: Square) -> Drawing {
        let sprites = self.sprites_on(square);
        all_of(sprites.iter().map(|sprite| sprite.motion()).collect())
    }

    #[must_use]
    pub fn drawn(&self) -> Drawing {
        let sprites = self.sprites();
        all_of(sprites.iter().map(|sprite| sprite.motion()).collect())
    }
}

fn is_on_pitch(player: &Player) -> bool {
    player_box_of(player) == PlayerBox::Pitch
}
