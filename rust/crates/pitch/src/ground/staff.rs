use alloc::{format, rc::Rc, string::String, vec::Vec};
use core::cell::RefCell;

use super::crew::{CrewArt, CrewRoom, Role, staff_model};
use crate::{
    figures::Facing,
    show::{Kit, Motion, Show},
    stage::{HitArea, Node, Point, Prop, Rect, Size, Tween},
};

const ARRIVE_MS: f64 = 250.0;
const PLAYER_DEPTH: f64 = 100.0;
const AREA: Rect = Rect::new(Point::new(-19.0, -58.0), Size::new(38.0, 64.0));

#[derive(Clone, Copy, Debug)]
pub(super) struct Member {
    pub(super) role: Role,
    pub(super) index: u32,
}

pub(super) struct Uniform<'a> {
    pub(super) roster: &'a str,
    pub(super) kit: Kit,
    pub(super) facing: Facing,
}

pub(super) struct StaffSprite {
    show: Show,
    node: Node,
    art: Option<CrewArt>,
    member: Member,
    facing: Facing,
    layers: RefCell<Vec<Node>>,
    shown: RefCell<String>,
}

impl StaffSprite {
    pub(super) fn new(
        room: (&Show, &Rc<CrewRoom>),
        (member, at): (Member, Point),
        uniform: &Uniform<'_>,
    ) -> Rc<Self> {
        let (show, room) = room;
        let stage = show.stage();
        let node = stage.container(stage.world());
        stage.set_position(node, at.x, at.y);
        stage.set_depth(node, PLAYER_DEPTH + at.y);
        stage.set_hit_area(node, HitArea::Rect(AREA));
        let model = staff_model(member.role, member.index, uniform.roster);
        let sprite = Rc::new(Self {
            show: show.clone(),
            node,
            art: CrewArt::of(&model),
            member,
            facing: uniform.facing,
            layers: RefCell::default(),
            shown: RefCell::default(),
        });
        let arrival = Rc::clone(&sprite).arrive((Rc::clone(room), model), uniform.kit);
        stage.spawn_for(node, arrival);
        let this = Rc::clone(&sprite);
        show.each_frame(move |_| this.tick());
        sprite
    }

    pub(super) const fn node(&self) -> Node {
        self.node
    }

    async fn arrive(self: Rc<Self>, (room, model): (Rc<CrewRoom>, String), kit: Kit) {
        let textures = room.layers(model).await;
        let Some(art) = self.art else {
            return;
        };
        let stage = self.show.stage();
        let standing = format!("idle/{}/0", self.facing.word());
        self.layers
            .replace(art.dress(stage, (self.node, &standing), (textures, kit)));
        self.shown.borrow_mut().clear();
        if !self.show.device().has_reduced_motion {
            let appear = Tween::of(self.node).from_to(Prop::Alpha, 0.0, 1.0);
            stage.tween(appear.duration(ARRIVE_MS));
        }
    }

    fn tick(&self) -> Motion {
        let (Some(art), false) = (self.art, self.show.device().has_reduced_motion) else {
            return Motion::Still;
        };
        let role = self.member.role;
        let beat = if role == Role::Cheerleader {
            1.0 / 6.0
        } else {
            1.5
        };
        let seconds = self.show.stage().now() / 1000.0 + f64::from(self.member.index) * beat;
        let (clip, index) = art.pose_at(role, seconds);
        let name = format!("{clip}/{}/{index}", self.facing.word());
        if *self.shown.borrow() != name {
            for layer in &*self.layers.borrow() {
                self.show.stage().set_frame(*layer, &name);
            }
            self.shown.replace(name);
        }
        Motion::Moving
    }
}
