use alloc::{boxed::Box, collections::BTreeMap, rc::Rc, string::String, vec::Vec};
use core::cell::{Cell, RefCell};

use domain::{
    commands::{Command, DeclareAction},
    events::{Event, PlayerSelected, StepId},
    game::Match,
    ids::PlayerId,
    kickoff::kick_record::kickoff_turn_of,
    rules::{
        awaiting_declaration::awaiting_declaration, jump::RouteStep, pitch_squares::is_wall_square,
    },
    square::Square,
    state::{
        kick::KickoffPlay,
        player::Player,
        questions::{Pending, Spell},
        words::{Action, BlockReplacement, Phase},
    },
};

use super::{
    confirmations::Confirmations,
    ports::{InteractionPitch, InteractionScene},
    state::{Click, PlanFinish, PlanStep, PlannedDeclaration, StepShown},
    target_preview::TargetPreview,
};
use crate::{
    ground::{Layer, Pitch},
    iso::pixel_to_grid,
    players::Players,
    show::{Company, Motion, Outcome, Show},
    stage::Point,
    tasks::Moment,
};

pub struct Ports {
    pub pitch: Rc<dyn InteractionPitch>,
    pub scene: Rc<dyn InteractionScene>,
}

pub struct Interaction {
    pub(super) show: Show,
    pub(super) pitch: Rc<dyn InteractionPitch>,
    pub(super) scene: Rc<dyn InteractionScene>,
    pub(super) confirmations: Confirmations,
    pub(super) selected: Cell<Option<PlayerId>>,
    pub(super) bite_targets: RefCell<Vec<PlayerId>>,
    pub(super) spell: Cell<Option<Spell>>,
    pub(super) hovered: Cell<Option<Square>>,
    pub(super) waypoints: RefCell<Vec<RouteStep>>,
    pub(super) finish: Cell<Option<PlanFinish>>,
    pub(super) undeclared: Cell<Option<PlannedDeclaration>>,
    pub(super) target_preview: TargetPreview,
    pub(super) mode: Cell<Option<Action>>,
    pub(super) replacement: Cell<Option<BlockReplacement>>,
    pub(super) step: Cell<Option<StepId>>,
    pub(super) steps: RefCell<Vec<PlanStep>>,
    pub(super) shown_steps: RefCell<Vec<StepShown>>,
    pub(super) has_moved_in_action: Cell<bool>,
    pub(super) is_aiming_jump: Cell<bool>,
    pub(super) is_route_held: Cell<bool>,
    pub(super) team_mate: Cell<Option<PlayerId>>,
    pub(super) kicker: Cell<Option<PlayerId>>,
    pub(super) first_target: Cell<Option<PlayerId>>,
    pub(super) sequence: Cell<u32>,
    pub(super) cancelled_at: RefCell<BTreeMap<PlayerId, u32>>,
    pub(super) is_busy: Cell<bool>,
    pub(super) news: RefCell<Moment>,
    pub(super) refusals: Cell<u32>,
    pub(super) kickoff_rings: RefCell<Vec<PlayerId>>,
    pub(super) has_kickoff_squares: Cell<bool>,
}

impl Interaction {
    #[must_use]
    pub fn new(show: &Show, pitch: &Rc<Pitch>, players: &Rc<Players>) -> Rc<Self> {
        let pitch: Rc<dyn InteractionPitch> = Rc::<Pitch>::clone(pitch);
        let scene: Rc<dyn InteractionScene> = Rc::<Players>::clone(players);
        Self::on(show, Ports { pitch, scene })
    }

    #[must_use]
    pub fn on(show: &Show, ports: Ports) -> Rc<Self> {
        let interaction = Rc::new(Self {
            show: show.clone(),
            pitch: ports.pitch,
            scene: ports.scene,
            confirmations: Confirmations::new(show),
            selected: Cell::default(),
            bite_targets: RefCell::default(),
            spell: Cell::default(),
            hovered: Cell::default(),
            waypoints: RefCell::default(),
            finish: Cell::default(),
            undeclared: Cell::default(),
            target_preview: TargetPreview::default(),
            mode: Cell::default(),
            replacement: Cell::default(),
            step: Cell::default(),
            steps: RefCell::default(),
            shown_steps: RefCell::default(),
            has_moved_in_action: Cell::default(),
            is_aiming_jump: Cell::default(),
            is_route_held: Cell::default(),
            team_mate: Cell::default(),
            kicker: Cell::default(),
            first_target: Cell::default(),
            sequence: Cell::default(),
            cancelled_at: RefCell::default(),
            is_busy: Cell::default(),
            news: RefCell::default(),
            refusals: Cell::default(),
            kickoff_rings: RefCell::default(),
            has_kickoff_squares: Cell::default(),
        });
        interaction.listen();
        let this = Rc::clone(&interaction);
        show.each_frame(move |_| {
            this.target_preview.publish(&this.show);
            Motion::Still
        });
        interaction
    }

    #[must_use]
    pub const fn mode(&self) -> Option<Action> {
        self.mode.get()
    }

    #[must_use]
    pub const fn selected_player(&self) -> Option<PlayerId> {
        self.selected.get()
    }

    #[must_use]
    pub fn last_waypoint(&self) -> Option<Square> {
        self.waypoints.borrow().last().map(|step| step.square)
    }

    pub(super) fn spawn(&self, work: impl Future<Output = ()> + 'static) {
        self.show.playback().spawn(work);
    }

    pub(super) fn notify(&self, text: impl Into<String>) {
        self.show.tell(&Event::Notification(text.into()));
    }

    pub(super) fn selected_on<'a>(&self, game: &'a Match) -> Option<&'a Player> {
        game.find(self.selected.get()?)
    }

    pub(super) fn is_local(&self) -> bool {
        matches!(
            self.show.viewer().company,
            Company::Local | Company::Practice
        )
    }

    pub(super) fn declare(&self, command: DeclareAction) -> bool {
        let outcome = self.show.command(&Command::DeclareAction(command));
        matches!(outcome, Outcome::Done | Outcome::Later)
    }

    pub(super) fn tell_selected(&self, player: Option<&Player>) {
        self.show.tell(&Event::PlayerSelected(PlayerSelected {
            player: player.cloned().map(Box::new),
        }));
    }

    pub(super) fn is_on_grid(&self, square: Square, margin: i32) -> bool {
        let layout = self.show.live().format.layout;
        let is_within = |at: i32, size: i8| at >= -margin && at < i32::from(size) + margin;
        is_within(square.column(), layout.cols) && is_within(square.row(), layout.rows)
    }

    pub(crate) fn pad_back(&self) {
        if self.last_waypoint().is_some() || self.finish.get().is_some() {
            self.show.tell(&Event::ClearMovePlan);
        } else if self.mode.get().is_some() && !self.has_moved_in_action.get() {
            self.show.tell(&Event::CancelAction);
        } else {
            self.deselect_player();
        }
    }

    pub(crate) fn is_pushing(&self) -> bool {
        matches!(self.show.live().pending, Some(Pending::PushDirection(_)))
    }

    pub(super) fn is_rolling_activation(&self) -> bool {
        let game = self.show.live();
        game.active
            .as_ref()
            .is_some_and(|active| active.activation_roll_started == Some(true))
    }

    pub(crate) fn passes_at_wall(&self, square: Square) -> bool {
        self.mode.get() == Some(Action::Pass)
            && self.step.get() == Some(StepId::Pass)
            && is_wall_square(&self.show.live().format, square)
    }

    pub(crate) fn has_selection(&self) -> bool {
        self.selected.get().is_some()
    }

    pub(crate) fn player_at_point(&self, at: Point) -> Option<PlayerId> {
        let game = self.board();
        game.player_at(pixel_to_grid(at)).map(|player| player.id)
    }

    pub(super) fn board(&self) -> Rc<Match> {
        if self.show.playback().is_caught_up() {
            self.show.live()
        } else {
            self.show.seen()
        }
    }

    pub fn handle_pointer_down(self: &Rc<Self>, at: Point) {
        if !self.may_act() || !self.show.playback().is_caught_up() {
            return;
        }
        let (square, is_pushing) = (pixel_to_grid(at), self.is_pushing());
        if self.is_on_grid(square, i32::from(is_pushing)) || self.passes_at_wall(square) {
            self.on_square_clicked(square);
        } else if !is_pushing {
            self.deselect_player();
        }
    }

    pub fn handle_pointer_move(&self, at: Point) {
        let square = pixel_to_grid(at);
        if !self.is_on_grid(square, 0) {
            return self.leave_pitch();
        }
        if self.hovered.replace(Some(square)) != Some(square) {
            self.on_square_hovered(square);
        }
    }

    pub fn leave_pitch(&self) {
        if self.hovered.take().is_none() {
            return;
        }
        self.clear_roll_previews();
        if !self.is_busy.get() && !self.is_route_held.get() {
            self.pitch.clear_path();
        }
        self.show.tell(&Event::HidePlayerInfo);
    }

    pub(super) fn on_square_clicked(self: &Rc<Self>, square: Square) {
        let game = self.show.live();
        let click = Click {
            square,
            player: game.player_at(square).map(|player| player.id),
        };
        if self.pick_target(&game, click) || self.is_busy.get() || self.is_rolling_activation() {
            return;
        }
        if let Some(pending) = &game.pending {
            return self.answer_pending(pending, click);
        }
        if self.is_aiming_jump.get() && self.has_selection() {
            return self.plan_jump_at(square);
        }
        if game.phase == Phase::Kickoff && !plays_kickoff_actions(&game) {
            return self.click_kickoff(&game, click);
        }
        self.click_in_play(click);
    }

    pub(super) fn on_square_hovered(&self, square: Square) {
        self.preview_fireball(square);
        let player = self.board().player_at(square).map(|player| player.id);
        self.show
            .tell(&player.map_or(Event::HidePlayerInfo, Event::ShowPlayerInfo));
        self.preview_square(square);
    }

    pub fn deselect_player(&self) {
        if self.is_pushing() {
            return;
        }
        if let Some(selected) = self.selected.take() {
            self.scene.unhighlight_player(selected);
        }
        self.forget_plan();
        self.clear_roll_previews();
        self.clear_all_highlights();
        self.pitch.clear_highlights();
        self.pitch.clear_path();
        self.leave_action_mode();
        self.has_moved_in_action.set(false);
        self.pitch.clear_pass_visualization();
        self.sequence.update(|sequence| sequence.wrapping_add(1));
        self.tell_selected(None);
    }

    pub(super) fn leave_action_mode(&self) {
        self.mode.set(None);
        self.replacement.set(None);
        self.step.set(None);
        self.is_aiming_jump.set(false);
        self.steps.borrow_mut().clear();
    }

    pub(super) fn clear_waypoints(&self) {
        self.waypoints.borrow_mut().clear();
    }

    fn forget_plan(&self) {
        self.clear_waypoints();
        self.drop_finish();
        self.undeclared.set(None);
        self.show.tell(&Event::ActionPlan(None));
    }

    pub(super) fn drop_finish(&self) {
        if self.finish.take().is_some() {
            self.show.tell(&Event::PassAimed(None));
        }
    }

    pub(super) fn clear_roll_previews(&self) {
        self.pitch.clear_hover();
        self.target_preview.clear();
        self.show.tell(&Event::TargetRollPreview(None));
        self.show.tell(&Event::RoutePreview(None));
        self.show.tell(&Event::PassAimed(None));
        self.pitch.clear_layer(Layer::AssistRing);
    }

    fn clear_all_highlights(&self) {
        self.pitch.clear_highlights();
        self.pitch.clear_path();
        self.pitch.clear_hover();
    }

    pub(super) fn reset_after_play(&self) {
        self.is_busy.set(false);
        self.deselect_player();
        self.pitch.clear_hover();
    }

    pub(super) fn declare_move_if_none(&self, player: PlayerId, action: Option<Action>) -> bool {
        if self.undeclared.get().is_some() {
            return true;
        }
        let moving = DeclareAction::of(player, Action::Move);
        if awaiting_declaration(&self.show.live(), player) {
            return self.declare(moving);
        }
        if action.is_none() {
            self.declare(moving);
        }
        if action == Some(Action::Block) {
            self.notify("Cannot Move during Block action");
        }
        action != Some(Action::Block)
    }
}

pub(super) fn plays_kickoff_actions(game: &Match) -> bool {
    kickoff_turn_of(game).is_some_and(|turn| matches!(turn.play, KickoffPlay::Actions(_)))
}
