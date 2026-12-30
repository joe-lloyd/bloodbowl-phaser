use alloc::{
    collections::BTreeSet,
    rc::{Rc, Weak},
    string::String,
    vec::Vec,
};
use core::cell::RefCell;

use domain::state::player::Player;

use super::sprite::{PlayerSprite, Stance};
use crate::{
    art::{Art, Sheet},
    show::{Motion, Show},
    stage::Node,
};

pub struct Cast {
    show: Show,
    art: Rc<Art>,
    sprites: RefCell<Vec<Weak<PlayerSprite>>>,
    ordered: RefCell<BTreeSet<String>>,
}

impl Cast {
    #[must_use]
    pub fn new(show: &Show, art: &Rc<Art>) -> Rc<Self> {
        let cast = Rc::new(Self {
            show: show.clone(),
            art: Rc::clone(art),
            sprites: RefCell::default(),
            ordered: RefCell::default(),
        });
        let this = Rc::clone(&cast);
        show.each_frame(move |delta| this.tick(delta));
        cast
    }

    #[must_use]
    pub fn enter(&self, player: &Player, stance: Stance) -> Rc<PlayerSprite> {
        let sprite = PlayerSprite::new(&self.show, player, stance);
        self.sprites.borrow_mut().push(Rc::downgrade(&sprite));
        sprite
    }

    #[must_use]
    pub fn sprites(&self) -> Vec<Rc<PlayerSprite>> {
        self.sprites
            .borrow()
            .iter()
            .filter_map(Weak::upgrade)
            .collect()
    }

    #[must_use]
    pub fn sprite_of(&self, node: Node) -> Option<Rc<PlayerSprite>> {
        let mut sprites = self.sprites().into_iter();
        sprites.find(|sprite| sprite.node() == node)
    }

    fn tick(&self, delta: f64) -> Motion {
        self.dress_newcomers();
        let mut motion = Motion::Still;
        for sprite in self.sprites() {
            if sprite.tick(delta) == Motion::Moving {
                motion = Motion::Moving;
            }
        }
        motion
    }

    fn dress_newcomers(&self) {
        let mut ordered = self.ordered.borrow_mut();
        let mut sprites = self.sprites();
        sprites.retain(|sprite| ordered.insert(sprite.texture_key().into()));
        if sprites.is_empty() {
            return;
        }
        let sheets: Vec<Sheet> = sprites.iter().map(|sprite| sprite.sheet()).collect();
        let art = Rc::clone(&self.art);
        self.show
            .stage()
            .spawn(async move { art.sheets(sheets).await });
    }
}
