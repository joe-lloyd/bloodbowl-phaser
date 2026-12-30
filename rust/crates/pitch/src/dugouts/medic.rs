use alloc::{format, rc::Rc, string::String};
use core::cell::RefCell;

use crate::{
    figures::Facing,
    ground::{CrewArt, CrewRoom, Role, staff_model},
    players::PLAYER_DEPTH,
    show::{Kit, Show},
    stage::{Node, Point},
};

domain::words!(MedicClip {
    Dash = "dash",
    Pickup = "pickup",
    Run = "run",
});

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
        let layers = art.dress(stage, (self.node, &self.shown.borrow()), (textures, kit));
        self.layers.replace(layers);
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
