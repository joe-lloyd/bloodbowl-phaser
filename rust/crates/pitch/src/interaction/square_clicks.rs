use alloc::{format, rc::Rc, vec::Vec};

use domain::{
    commands::DeclareAction,
    events::{ActionSelected, StepId},
    game::Match,
    ids::{PlayerId, TeamId},
    managers::block_manager::preview_block,
    rules::{
        awaiting_declaration::awaiting_declaration,
        block_replacements::{block_replacement_label, is_legal_block_replacement_target},
        jump::RouteStep,
    },
    service::dispatch::has_used_blitz_block,
    square::Square,
    state::{
        player::Player,
        words::{Action, BlockReplacement},
    },
};

use super::{
    controller::Interaction,
    ownership::{is_downed, is_own_actor},
    state::{Click, Entry, PLANNED_MOVE},
    step_clicks::attack,
};

#[derive(Clone, Copy)]
struct Contact {
    attacker: PlayerId,
    target: PlayerId,
    square: Square,
}

#[derive(Default)]
struct Declared {
    action: Option<Action>,
    replacement: Option<BlockReplacement>,
}

fn declaration_of(game: &Match, player: PlayerId) -> Declared {
    let active = game
        .active_as(player)
        .filter(|_| !awaiting_declaration(game, player));
    active.map_or_default(|active| Declared {
        action: active.action,
        replacement: active
            .block_replacement
            .filter(|_| active.block_replacement_used != Some(true)),
    })
}

const fn chosen(player: PlayerId, action: Action, against: Option<TeamId>) -> ActionSelected {
    ActionSelected {
        action,
        player,
        block_replacement: None,
        razzle_dazzle: None,
        half: None,
        against,
        team_mate_mode: None,
    }
}

impl Interaction {
    pub(super) fn plan_jump_at(&self, square: Square) {
        let game = self.show.live();
        let player = self.selected.get().and_then(|player| game.find(player));
        let Some(player) = player else {
            return;
        };
        let targets: Vec<_> = self.planned_jump_targets(&game, player);
        let Some(landing) = targets.into_iter().find(|target| target.dest == square) else {
            return self.notify("Click one of the highlighted landing squares to Jump.");
        };
        self.is_aiming_jump.set(false);
        self.waypoints.borrow_mut().push(RouteStep::jump(landing));
        self.show_steps();
        self.draw_current_path();
        self.refresh_player_visualization(player.id);
    }

    async fn roll_allows(&self, player: PlayerId, action: Action) -> bool {
        !self.is_rolling_activation() || self.settle_activation_roll(player, action).await
    }

    async fn foul_instead_of_block(self: Rc<Self>, contact: Contact) {
        let (player, game) = (contact.attacker, self.show.live());
        let target = game.find(contact.target).map(|target| target.team);
        let against = target.filter(|_| game.teams.len() > 2);
        if self.undeclared.get().is_some() {
            self.clear_waypoints();
            self.drop_finish();
            self.pitch.clear_path();
            let foul = chosen(player, Action::Foul, against);
            Rc::clone(&self).select_action(foul).await;
        } else if !self.declares_foul(player, against).await {
            return;
        }
        if self.roll_allows(player, Action::Foul).await {
            self.on_square_clicked(contact.square);
        }
    }

    async fn declares_foul(&self, player: PlayerId, against: Option<TeamId>) -> bool {
        if !self.passes_gates(player, Action::Foul).await {
            return false;
        }
        let is_declared = self.declare(DeclareAction {
            against,
            ..DeclareAction::of(player, Action::Foul)
        });
        if is_declared {
            self.enter_action_mode(Entry {
                player,
                action: Action::Foul,
                replacement: None,
            });
        } else {
            self.notify(
                "A downed player can only be Fouled, and this player cannot Foul now.",
            );
        }
        is_declared
    }

    fn click_blitz_block(self: &Rc<Self>, click: Click) {
        let game = self.show.live();
        let blitzer = self.selected.get().and_then(|player| game.find(player));
        let target = click.player.and_then(|player| game.find(player));
        let downed = blitzer.zip(target).filter(|(blitzer, target)| {
            target.team != blitzer.team
                && is_downed(target)
                && blitzer.at.is_some_and(|at| at.is_beside(click.square))
        });
        let Some((blitzer, target)) = downed else {
            return self.click_pitch(click);
        };
        self.spawn(Rc::clone(self).foul_instead_of_block(Contact {
            attacker: blitzer.id,
            target: target.id,
            square: click.square,
        }));
    }

    async fn attack_instead_of_block(self: Rc<Self>, contact: Contact, with: BlockReplacement) {
        let game = self.show.live();
        let pair = game.find(contact.attacker).zip(game.find(contact.target));
        let Some((attacker, target)) = pair else {
            return;
        };
        if !is_legal_block_replacement_target(attacker, target, with) {
            let label = block_replacement_label(with);
            return self.notify(format!(
                "{label} cannot target {} — keep moving or end the activation.",
                target.name()
            ));
        }
        let command = attack(Some(with), contact.attacker, contact.target);
        self.run_then_deselect(command).await;
    }

    async fn preview_after_roll(&self, contact: Contact) {
        self.deselect_player();
        if self.roll_allows(contact.attacker, Action::Block).await {
            self.show
                .rehearse(|m| preview_block(m, contact.attacker, contact.target));
        }
    }

    async fn declares_block(&self, player: PlayerId) -> bool {
        if !self.passes_gates(player, Action::Block).await {
            return false;
        }
        let is_declared = self.declare(DeclareAction::of(player, Action::Block));
        if !is_declared {
            self.notify("This player cannot Block (down players must Blitz).");
        }
        is_declared
    }

    async fn block_from_click(self: Rc<Self>, contact: Contact) {
        let game = self.show.live();
        if game.find(contact.target).is_some_and(is_downed) {
            return self.foul_instead_of_block(contact).await;
        }
        if has_used_blitz_block(&game, contact.attacker) {
            return self.notify("This Blitz has already used its Block — keep moving.");
        }
        let declared = declaration_of(&game, contact.attacker);
        if let Some(with) = declared.replacement {
            return self.attack_instead_of_block(contact, with).await;
        }
        if declared.action == Some(Action::Move) {
            return self.notify("Cannot Block during Move action (need Blitz)");
        }
        if declared.action.is_some() || self.declares_block(contact.attacker).await {
            self.preview_after_roll(contact).await;
        }
    }

    fn blocker_beside(&self, game: &Match, target: &Player) -> Option<PlayerId> {
        let blocker = game.find(self.selected.get()?)?;
        let is_near = blocker
            .at
            .zip(target.at)
            .is_some_and(|(from, to)| from.distance(to) <= 1);
        let is_rival = blocker.team != target.team;
        (is_near && is_rival && is_own_actor(game, blocker)).then_some(blocker.id)
    }

    fn click_other_player(self: &Rc<Self>, target: PlayerId, square: Square) {
        let (game, mode) = (self.show.live(), self.mode.get());
        let may_block = matches!(mode, None | Some(Action::Block | Action::Blitz));
        let there = game.find(target).filter(|_| may_block);
        if let Some(attacker) = there.and_then(|there| self.blocker_beside(&game, there)) {
            let contact = Contact {
                attacker,
                target,
                square,
            };
            return self.spawn(Rc::clone(self).block_from_click(contact));
        }
        match mode.filter(|mode| !may_block && *mode != Action::Move) {
            Some(mode) => self.notify(format!("Finish your {mode} Action first!")),
            None => self.select_player(target),
        }
    }

    async fn is_ready_to_route(&self, player: PlayerId) -> bool {
        let action = self.planned_action_for(player);
        if action.is_none() && self.defers_gates(player, Action::Move) {
            self.undeclared.set(Some(PLANNED_MOVE));
            return true;
        }
        if action.is_none() && !self.passes_gates(player, Action::Move).await {
            return false;
        }
        self.declare_move_if_none(player, action)
    }

    async fn click_empty_square(self: Rc<Self>, (player, end): (PlayerId, Square), to: Square) {
        if !self.is_ready_to_route(player).await {
            return;
        }
        if self.last_waypoint().unwrap_or(end) == to {
            self.go_plan().await;
        } else {
            self.add_waypoint(to);
        }
    }

    fn click_pitch(self: &Rc<Self>, click: Click) {
        let selected = self.selected.get();
        if let Some(player) = click.player {
            if selected != Some(player) {
                self.click_other_player(player, click.square);
            }
            return;
        }
        let game = self.show.live();
        let runner = selected.and_then(|player| game.find(player));
        let runner = runner.filter(|runner| is_own_actor(&game, runner));
        match runner.and_then(|runner| Some((runner.id, runner.at?))) {
            Some(runner) => {
                self.spawn(Rc::clone(self).click_empty_square(runner, click.square));
            }
            None => self.deselect_player(),
        }
    }

    pub(super) fn click_in_play(self: &Rc<Self>, click: Click) {
        let game = self.show.live();
        if let Some(finish) = self.finish_kind_at(&game, click) {
            return self.plan_finish_at(&game, finish, click);
        }
        if self.click_step(click) {
            return;
        }
        let is_blocking =
            self.mode.get() == Some(Action::Blitz) && self.step.get() == Some(StepId::Block);
        if is_blocking && self.has_selection() {
            self.click_blitz_block(click);
        } else {
            self.click_pitch(click);
        }
    }
}
