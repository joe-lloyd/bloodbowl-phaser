use alloc::{format, rc::Rc, string::String};
use core::cell::RefCell;

use crate::{
    figures::Facing,
    ground::{CrewArt, CrewRoom, Role, staff_model},
    players::PLAYER_DEPTH,
    show::{Kit, Show},
    stage::{Node, Point, Size},
};

const DENSITY: f64 = 2.0;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(super) enum MedicClip {
    Dash,
    Pickup,
    Run,
}

impl MedicClip {
    const fn word(self) -> &'static str {
        match self {
            Self::Dash => "dash",
            Self::Pickup => "pickup",
            Self::Run => "run",
        }
    }
}

pub(super) struct Medic {
    show: Show,
    node: Node,
    layers: RefCell<alloc::vec::Vec<Node>>,
    shown: RefCell<String>,
}

impl Medic {
    pub(super) fn call((show, room): (&Show, &Rc<CrewRoom>), (index, kit): (u32, Kit)) -> Rc<Self> {
        let stage = show.stage();
        let medic = Rc::new(Self {
            show: show.clone(),
            node: stage.container(stage.world()),
            layers: RefCell::default(),
            shown: RefCell::new(String::from("idle/s/0")),
        });
        let model = staff_model(Role::Medic, index, "");
        if let Some(art) = CrewArt::of(&model) {
            let (arriving, room) = (Rc::clone(&medic), Rc::clone(room));
            stage.spawn_for(medic.node, async move {
                let textures = room.layers(model).await;
                arriving.dress(art, kit, textures);
            });
        }
        medic
    }

    fn dress(&self, art: CrewArt, kit: Kit, textures: [Option<crate::stage::TextureId>; 3]) {
        let stage = self.show.stage();
        let shadow = stage.ellipse(self.node, Size::new(32.0, 13.0));
        stage.set_position(shadow, 0.0, 1.0);
        stage.set_fill_style(shadow, 0, 0.25);
        let tints = [None, Some(kit.primary), Some(kit.secondary)];
        for (texture, tint) in textures.into_iter().zip(tints) {
            let Some(texture) = texture else {
                continue;
            };
            let layer = stage.sprite(self.node, texture, &self.shown.borrow());
            stage.set_origin(layer, art.anchor.x / art.frame, art.anchor.y / art.frame);
            stage.set_scale(layer, 1.0 / DENSITY);
            if let Some(tint) = tint {
                stage.set_tint(layer, tint);
            }
            self.layers.borrow_mut().push(layer);
        }
    }

    pub(super) fn carry(&self, at: Point, (clip, facing, frame): (MedicClip, Facing, u32)) {
        let stage = self.show.stage();
        stage.set_position(self.node, at.x, at.y);
        stage.set_depth(self.node, PLAYER_DEPTH + at.y);
        let name = format!("{}/{}/{frame}", clip.word(), facing.word());
        if *self.shown.borrow() != name {
            for layer in &*self.layers.borrow() {
                stage.set_frame(*layer, &name);
            }
            self.shown.replace(name);
        }
    }

    pub(super) fn leave(&self) {
        self.show.stage().destroy(self.node);
    }
}
