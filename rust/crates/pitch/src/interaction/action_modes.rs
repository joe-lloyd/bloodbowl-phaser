use alloc::{format, rc::Rc, vec::Vec};

use domain::{
    commands::{CancelAction, Command, DeclareAction, EndActivation, StandUp},
    events::{
        ActionModeChanged, ActionSelected, CameraChooseNextPlayer, Event, MovementHalf,
        NetworkCommandRejected, PlayerMovedInAction, StepId,
    },
    game::Match,
    ids::PlayerId,
    kickoff::kickoff_turn::is_turn_running,
    rules::awaiting_declaration::{awaiting_declaration, rage_leaves_open},
    service::activation::has_player_acted,
    skills::{contexts::ActivationGate, folds::activation_gates},
    state::{
        player::Player,
        turn::Active,
        words::{Action, BlockReplacement, Status, TeamMateMode},
    },
};

use super::{
    action_steps::{STAND_UP_STEP, action_steps_for, kick_team_mate_steps},
    confirmations::{Reply, gate_request},
    controller::Interaction,
    ownership::is_same_turn,
    plan::plans_before_declaring,
    state::{Entry, PlanStep, PlannedDeclaration, SELECTED},
};
use crate::{ground::Layer, show::Outcome};

const DECLARE: &str = "declare-action";
const CANCEL: &str = "cancel-action";
const SECOND_ACTION_MS: f64 = 50.0;

const fn step_of(half: MovementHalf) -> StepId {
    match half {
        MovementHalf::Jump => StepId::Jump,
        MovementHalf::Standup => StepId::StandUp,
    }
}

fn replacement_of(chosen: &ActionSelected) -> Option<BlockReplacement> {
    chosen
        .block_replacement
        .or_else(|| BlockReplacement::from_word(chosen.action.word()))
}

impl Interaction {
    fn steps_for(&self, entry: Entry) -> Vec<PlanStep> {
        let kicks =
            entry.action == Action::ThrowTeamMate && self.kicker.get() == Some(entry.player);
        if kicks {
            kick_team_mate_steps()
        } else {
            action_steps_for(entry.action, entry.replacement)
        }
    }

    pub(super) fn enter_action_mode(&self, entry: Entry) {
        self.enter_on(entry, &self.board());
    }

    fn enter_on(&self, entry: Entry, board: &Match) {
        self.mode.set(Some(entry.action));
        self.replacement.set(entry.replacement);
        self.has_moved_in_action.set(false);
        self.sequence.update(|sequence| sequence.wrapping_add(1));
        if entry.action == Action::MultipleBlock {
            self.first_target.set(None);
        } else if entry.action == Action::ThrowTeamMate {
            self.team_mate.set(None);
        }
        let mut steps = self.steps_for(entry);
        let game = self.show.live();
        let is_prone = game
            .find(entry.player)
            .is_some_and(|player| player.is(Status::Prone));
        if is_prone && steps.iter().all(|step| step.id != StepId::Move) {
            steps.insert(0, STAND_UP_STEP);
        }
        self.step.set(steps.first().map(|step| step.id));
        self.steps.replace(steps);
        self.is_aiming_jump.set(false);
        self.show_steps();
        self.announce_mode(entry);
        self.visualize_on(board, entry.player);
    }

    fn announce_mode(&self, entry: Entry) {
        self.show.tell(&Event::ActionModeChanged(ActionModeChanged {
            player: entry.player,
            action: entry.action,
            block_replacement: entry.replacement,
            auto_select_move: true,
        }));
    }

    fn plan_without_declaring(&self, chosen: &ActionSelected, entry: Entry) -> bool {
        let can_wait = chosen.razzle_dazzle != Some(true)
            && chosen.half != Some(MovementHalf::Standup)
            && plans_before_declaring(entry.action, entry.replacement)
            && self.defers_gates(entry.player, entry.action);
        if !can_wait {
            return false;
        }
        self.undeclared.set(Some(PlannedDeclaration {
            action: entry.action,
            against: chosen.against,
            team_mate_mode: chosen.team_mate_mode,
        }));
        self.enter_action_mode(entry);
        self.publish_plan();
        true
    }

    pub(super) async fn select_action(self: Rc<Self>, chosen: ActionSelected) {
        let ActionSelected { action, player, .. } = chosen;
        if action == Action::ThrowTeamMate {
            let is_kick = chosen.team_mate_mode == Some(TeamMateMode::Kick);
            self.kicker.set(is_kick.then_some(player));
        }
        let entry = Entry {
            player,
            action,
            replacement: replacement_of(&chosen),
        };
        if self.plan_without_declaring(&chosen, entry) {
            return self.select_half(chosen.half);
        }
        self.undeclared.set(None);
        if action == Action::Forgoe {
            self.finish_activation(player);
            return self.deselect_player();
        }
        if self.passes_gates(player, action).await {
            self.declare_now(&chosen, entry);
        }
    }

    fn select_half(self: &Rc<Self>, half: Option<MovementHalf>) {
        if let Some(half) = half {
            self.select_step(step_of(half));
        }
    }

    fn declare_now(self: &Rc<Self>, chosen: &ActionSelected, entry: Entry) {
        let ActionSelected { action, player, .. } = *chosen;
        let before = self.board();
        let sequence = self.sequence.get();
        let is_declared = self.declare(DeclareAction {
            block_replacement: entry.replacement,
            razzle_dazzle: chosen.razzle_dazzle.filter(|is_on| *is_on),
            against: chosen.against,
            team_mate_mode: chosen.team_mate_mode,
            ..DeclareAction::of(player, action)
        });
        if is_declared {
            if self.sequence.get() != sequence {
                return self.announce_mode(entry);
            }
            self.enter_on(entry, &before);
            self.select_half(chosen.half);
        } else {
            self.notify(format!("Cannot declare {action} (Already used?)"));
        }
    }

    async fn stand_up_step(self: Rc<Self>, player: PlayerId) {
        if !self.declare_planned(player).await {
            return;
        }
        if let Some(action) = self.mode.get()
            && self.is_rolling_activation()
            && !self.settle_activation_roll(player, action).await
        {
            return;
        }
        let command = Command::StandUp(StandUp { player });
        if let Err(reason) = self.run(&command).await {
            return self.notify(format!("Cannot Stand Up: {reason}"));
        }
        let game = self.show.live();
        if !game
            .find(player)
            .is_some_and(|player| player.is(Status::Active))
        {
            return self.deselect_player();
        }
        self.steps
            .borrow_mut()
            .retain(|step| step.id != StepId::StandUp);
        let first = self.steps.borrow().first().map(|step| step.id);
        self.step.set(Some(first.unwrap_or(StepId::Move)));
        self.show_steps();
        self.after_move(player, Vec::new());
    }

    fn jump_step(&self, player: PlayerId) {
        self.is_aiming_jump.set(true);
        self.step.set(Some(StepId::Move));
        self.show_steps();
        self.refresh_player_visualization(player);
        self.draw_jump_aim(None);
        self.notify("Jump: pick a highlighted landing square to add it to the plan.");
    }

    fn leave_ball_step(&self) {
        let game = self.show.live();
        let Some(carrier) = self.ball_leaver(&game) else {
            return;
        };
        if self.mode.get() != Some(Action::Move) {
            self.enter_action_mode(Entry {
                player: carrier.id,
                action: Action::Move,
                replacement: None,
            });
            self.has_moved_in_action
                .set(game.turn.movement_used.count(carrier.id) > 0);
        }
        self.is_aiming_jump.set(false);
        self.step.set(Some(StepId::LeaveBall));
        self.show_steps();
        self.refresh_player_visualization(carrier.id);
        self.draw_drop_squares(&game, carrier);
        self.notify(format!(
            "Fumblerooski: pick a gold square next to {} to leave the ball.",
            carrier.name()
        ));
    }

    fn is_step_available(&self, step: StepId) -> bool {
        let is_listed = self.steps.borrow().iter().any(|known| known.id == step);
        is_listed || self.movement_half(&self.show.live()).map(step_of) == Some(step)
    }

    pub(super) fn select_step(self: &Rc<Self>, step: StepId) {
        if step == StepId::LeaveBall {
            self.leave_ball_step();
        } else if self.is_step_available(step) {
            self.switch_step(step);
        }
    }

    fn switch_step(self: &Rc<Self>, step: StepId) {
        if self.step.get() == Some(StepId::LeaveBall) {
            self.pitch.clear_layer(Layer::Highlight);
        }
        let player = self.selected.get();
        if let Some(player) = player.filter(|_| step == StepId::StandUp) {
            return self.spawn(Rc::clone(self).stand_up_step(player));
        }
        let is_new_jump = step == StepId::Jump && !self.is_aiming_jump.get();
        if let Some(player) = player.filter(|_| is_new_jump) {
            return self.jump_step(player);
        }
        self.is_aiming_jump.set(false);
        let step = if step == StepId::Jump {
            StepId::Move
        } else {
            step
        };
        self.step.set(Some(step));
        self.show_steps();
        if let Some(player) = player {
            self.refresh_player_visualization(player);
        }
        match self.hovered.get() {
            Some(square) => self.on_square_hovered(square),
            None => self.preview_aim(),
        }
    }

    fn forget_action(&self, player: PlayerId) {
        self.drop_finish();
        self.clear_waypoints();
        self.pitch.clear_path();
        self.leave_action_mode();
        self.pitch.clear_pass_visualization();
        self.sequence.update(|sequence| sequence.wrapping_add(1));
        let game = self.show.live();
        if let Some(known) = game.find(player) {
            self.tell_selected(Some(known));
            self.refresh_player_visualization(player);
        }
        self.publish_plan();
    }

    pub(super) fn cancel_action(&self) {
        let Some(player) = self.selected.get() else {
            return;
        };
        if self.undeclared.take().is_some() {
            return self.forget_action(player);
        }
        if self.has_moved_in_action.get() {
            return;
        }
        if !self.is_cancelled(player) {
            return self.notify("This Action is already committed and cannot be cancelled.");
        }
        self.forget_action(player);
        let now = self.sequence.get();
        self.cancelled_at.borrow_mut().insert(player, now);
    }

    fn is_cancelled(&self, player: PlayerId) -> bool {
        let command = Command::CancelAction(CancelAction { player });
        matches!(self.show.command(&command), Outcome::Done | Outcome::Later)
    }

    fn finish_activation(&self, player: PlayerId) {
        self.show
            .command(&Command::EndActivation(EndActivation { player }));
    }

    fn is_stale(&self, (player, refusal): (PlayerId, &NetworkCommandRejected)) -> bool {
        let mode = self.mode.get().map(Action::word);
        let cancelled = self.cancelled_at.borrow().get(&player).copied();
        (refusal.command_type == DECLARE && mode == refusal.action.as_deref())
            || (refusal.command_type == CANCEL && cancelled == Some(self.sequence.get()))
    }

    pub(super) fn reconcile_rejected_command(&self, refusal: &NetworkCommandRejected) {
        self.refusals.update(|refusals| refusals.wrapping_add(1));
        let player = self.selected.get().filter(|_| !self.is_local());
        let Some(player) = player.filter(|player| refusal.player == Some(*player)) else {
            return;
        };
        if !self.is_stale((player, refusal)) {
            return;
        }
        self.cancelled_at.borrow_mut().remove(&player);
        self.deselect_player();
        self.notify(
            "The board was out of sync — your last action wasn't accepted. Please reselect the player.",
        );
        self.select_player(player);
    }

    pub(super) fn end_activation(&self) {
        let Some(player) = self.selected.get() else {
            return;
        };
        let before = self.show.live();
        self.finish_activation(player);
        if self.selected.get() != Some(player) {
            return;
        }
        self.deselect_player();
        let game = self.show.live();
        let is_free = game.active.is_none() || !self.is_local();
        if let Some(team) = game.active_team
            && is_same_turn(&before, &game)
            && is_free
            && is_turn_running(&game)
        {
            self.show
                .tell(&Event::CameraChooseNextPlayer(CameraChooseNextPlayer {
                    team,
                    player,
                }));
        }
    }

    fn is_resumable(&self, game: &Match, player: &Player) -> bool {
        !has_player_acted(game, player.id) && self.show.viewer().coaches(player.team)
    }

    fn resume(&self, player: &Player, (action, step): (Action, StepId)) {
        self.selected.set(Some(player.id));
        self.mode.set(Some(action));
        self.step.set(Some(step));
        self.has_moved_in_action.set(true);
        if action == Action::Blitz {
            self.clear_waypoints();
            self.pitch.clear_path();
        }
        self.scene.highlight_player(player.id, SELECTED);
        self.tell_selected(Some(player));
    }

    pub(super) fn resume_blitz_move(&self, player: PlayerId) {
        let game = self.show.live();
        let blitzer = game.find(player);
        let Some(blitzer) = blitzer.filter(|blitzer| self.is_resumable(&game, blitzer)) else {
            return;
        };
        self.resume(blitzer, (Action::Blitz, StepId::Move));
        self.steps.replace(action_steps_for(Action::Move, None));
        self.show_steps();
        self.refresh_player_visualization(player);
    }

    pub(super) fn resume_ball_and_chain(&self, player: PlayerId) {
        let game = self.show.live();
        let fanatic = game.find(player);
        let Some(fanatic) = fanatic.filter(|fanatic| self.is_resumable(&game, fanatic)) else {
            return;
        };
        self.resume(fanatic, (Action::BallAndChain, StepId::Swing));
        self.steps
            .replace(action_steps_for(Action::BallAndChain, None));
        self.show_steps();
        self.show
            .tell(&Event::PlayerMovedInAction(PlayerMovedInAction { player }));
        self.refresh_player_visualization(player);
    }

    pub(super) fn pending_gates(&self, player: PlayerId, action: Action) -> Vec<ActivationGate> {
        let game = self.show.live();
        let Some(player) = game
            .find(player)
            .filter(|_| game.active_as(player).is_none())
        else {
            return Vec::new();
        };
        let mates: Vec<&Player> = game.teammates_of(player.id).collect();
        activation_gates(player, action, &mates)
    }

    pub(super) fn defers_gates(&self, player: PlayerId, action: Action) -> bool {
        !self.pending_gates(player, action).is_empty()
    }

    pub(super) async fn passes_gates(&self, player: PlayerId, action: Action) -> bool {
        let gates = self.pending_gates(player, action);
        let game = self.show.live();
        let Some(roller) = game.find(player).filter(|_| !gates.is_empty()) else {
            return true;
        };
        let request = gate_request(roller, &gates);
        let reply = self.confirmations.choose("gate", request).await;
        reply == Reply::Confirm && self.selected.get() == Some(player)
    }

    fn release_active(&self, active: &Active) {
        let player = active.player;
        if active.committed == Some(true) {
            return self.finish_activation(player);
        }
        let used = self.show.live().turn.movement_used.count(player);
        let is_unspent = active.action.is_some() && used == 0;
        let stays_open = rage_leaves_open(Some(active));
        if is_unspent || !stays_open {
            self.is_cancelled(player);
        }
        if stays_open {
            self.finish_activation(player);
        }
    }

    fn release_previous_player(&self, player: &Player) {
        let game = self.show.live();
        let is_own_turn = game.active_team == Some(player.team);
        if let Some(active) = &game.active {
            if active.player != player.id && is_own_turn {
                self.release_active(active);
            }
            return;
        }
        let before = self.selected.get().filter(|before| *before != player.id);
        let is_half_done = |before: &PlayerId| {
            game.turn.movement_used.count(*before) > 0 && !has_player_acted(&game, *before)
        };
        if let Some(before) = before.filter(is_half_done) {
            self.finish_activation(before);
        }
    }

    pub(super) fn select_player(&self, id: PlayerId) {
        let before = self.show.live();
        let Some(player) = before.find(id) else {
            return;
        };
        let is_own_turn = before.active_team == Some(player.team);
        self.release_previous_player(player);
        self.deselect_player();
        let game = self.show.live();
        if !is_same_turn(&before, &game) {
            return;
        }
        self.selected.set(Some(id));
        self.scene.highlight_player(id, SELECTED);
        self.tell_selected(game.find(id));
        let resumed = game
            .active_as(id)
            .filter(|_| is_own_turn && !has_player_acted(&game, id));
        let Some((action, replacement)) = resumed.and_then(resumed_action) else {
            return self.refresh_player_visualization(id);
        };
        self.enter_action_mode(Entry {
            player: id,
            action,
            replacement,
        });
        self.has_moved_in_action
            .set(game.turn.movement_used.count(id) > 0);
    }

    pub(super) fn resume_active_player(&self) {
        let game = self.show.live();
        let active = game
            .active
            .as_ref()
            .filter(|active| active.action.is_some());
        let player = active.and_then(|active| game.find(active.player));
        if let Some(player) = player.filter(|player| self.show.viewer().coaches(player.team)) {
            self.select_player(player.id);
        }
    }

    pub(super) async fn await_declaration(self: Rc<Self>, player: PlayerId) {
        self.show.playback().clock().wait(SECOND_ACTION_MS).await;
        self.show.playback().caught_up().await;
        if awaiting_declaration(&self.show.live(), player) {
            self.select_player(player);
        }
    }
}

fn resumed_action(active: &Active) -> Option<(Action, Option<BlockReplacement>)> {
    let razzle = active.razzle.as_ref();
    let is_waiting = razzle.is_some_and(|razzle| razzle.awaiting_second == Some(true));
    let action = active.action.filter(|_| !is_waiting)?;
    Some((action, active.block_replacement))
}
