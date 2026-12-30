use alloc::rc::Rc;

use domain::{events::Event, ids::PlayerId, square::Square, state::words::Phase};

use crate::{
    camera::{Answer, CameraController, TouchController, TouchTargets},
    ground::{Focus, Pitch, Scenery},
    interaction::Interaction,
    iso::pixel_to_grid,
    players::Players,
    show::Show,
    stage::{Contact, ContactKind, Node, Point},
};

const WHOLE_PITCH_MS: f64 = 600.0;
const ESCAPE: &str = "Escape";

#[derive(Clone)]
pub struct Table {
    pub show: Show,
    pub scenery: Rc<Scenery>,
    pub pitch: Rc<Pitch>,
    pub players: Rc<Players>,
    pub camera: Rc<CameraController>,
    pub interaction: Rc<Interaction>,
}

impl Table {
    pub fn wire(self) {
        self.wire_pointer_input();
        self.wire_touch_input();
    }

    fn is_setup_active(&self) -> bool {
        self.show.live().phase == Phase::Setup
    }

    fn is_on_pitch(&self, square: Square) -> bool {
        self.show.live().format.layout.is_inside(square)
    }

    fn click_background(&self) {
        if self.is_setup_active() {
            self.interaction.leave_chosen();
        } else {
            self.interaction.deselect_player();
        }
    }

    fn click_outside(&self, at: Point) {
        let square = pixel_to_grid(at);
        if !self.is_on_pitch(square) && !self.interaction.passes_at_wall(square) {
            self.click_background();
        }
    }

    fn press(&self, at: Point, touched: Option<PlayerId>) {
        if self.is_setup_active() {
            self.interaction.set_up_at(at, touched);
        } else {
            self.interaction.handle_pointer_down(at);
        }
    }

    fn wire_pointer_input(&self) {
        let table = self.clone();
        self.show.on_contact(move |contact| table.answer(contact));
        let table = self.clone();
        self.show.on_key(move |key| {
            if key == ESCAPE {
                table.click_background();
            }
        });
    }

    fn player_of(&self, node: Option<Node>) -> Option<PlayerId> {
        node.and_then(|node| self.players.player_of(node))
    }

    fn answer(&self, contact: &Contact) {
        if contact.node.is_some() || contact.pointer.is_touch {
            return;
        }
        let at = contact.pointer.world;
        match contact.kind {
            ContactKind::Down => self.press_with_the_mouse(contact),
            ContactKind::Move => self.hover(at),
            ContactKind::Leave => self.leave(),
            ContactKind::Over
            | ContactKind::Out
            | ContactKind::Up
            | ContactKind::Wheel(_)
            | ContactKind::DragStart
            | ContactKind::Drag(_)
            | ContactKind::DragEnd => {}
        }
    }

    fn press_with_the_mouse(&self, contact: &Contact) {
        let at = contact.pointer.world;
        let touched = self.show.stage().hit_test(contact.pointer.at);
        if touched.is_some_and(|node| self.scenery.is_crew(node)) {
            return;
        }
        if touched.is_none() {
            self.click_outside(at);
        }
        self.press(at, self.player_of(touched));
    }

    fn hover(&self, at: Point) {
        if !self.is_setup_active() {
            return self.interaction.handle_pointer_move(at);
        }
        let square = pixel_to_grid(at);
        if self.is_on_pitch(square) {
            self.pitch.highlight_hover_square(square, Focus::Square);
        } else {
            self.pitch.clear_hover();
        }
    }

    fn leave(&self) {
        if self.is_setup_active() {
            self.pitch.clear_hover();
        } else {
            self.interaction.leave_pitch();
        }
    }

    fn wire_touch_input(self) {
        let (show, camera) = (self.show.clone(), Rc::clone(&self.camera));
        TouchController::install(&show, &camera, self);
    }
}

impl TouchTargets for Table {
    fn tap(&self, at: Point) {
        self.click_outside(at);
        self.press(at, None);
    }

    fn fit_all(&self, at: Point) -> Answer {
        let interaction = &self.interaction;
        if interaction.has_selection() || interaction.player_at_point(at).is_some() {
            return Answer::Declined;
        }
        self.camera.reset(WHOLE_PITCH_MS);
        Answer::Taken
    }

    fn show_card(&self, at: Point) -> Answer {
        let Some(player) = self.interaction.player_at_point(at) else {
            return Answer::Declined;
        };
        self.show.tell(&Event::ShowPlayerInfo(player));
        Answer::Taken
    }

    fn start_route(&self, at: Point) -> Answer {
        if self.is_setup_active() {
            return Answer::Declined;
        }
        self.interaction.start_route_drag(at)
    }

    fn route_to(&self, at: Point) {
        self.interaction.drag_route_to(at);
    }
}
