use alloc::vec::Vec;

use domain::{
    events::{ActionStep, Event, MovementHalf, StepId, UpdateActionSteps},
    game::Match,
    ids::PlayerId,
    kickoff::drive_effects::with_drive_modifiers,
    rules::{
        fumblerooski::may_leave_ball,
        jump::{JUMP_COST, JumpTarget, LegalJumpTargetsArgs, legal_jump_targets, route_squares},
    },
    skills::movement::{move_allowance, stand_up_cost},
    state::{
        player::Player,
        words::{ConditionKind, Status},
    },
};

use super::{
    action_steps::LEAVE_BALL_STEP,
    controller::Interaction,
    state::{PlanStep, StepShown},
};

fn standing_cost(mover: &Player) -> i32 {
    if mover.is(Status::Prone) {
        stand_up_cost(mover)
    } else {
        0
    }
}

pub(super) fn movement_started(game: &Match, mover: &Player) -> i32 {
    game.turn.movement_used.count(mover.id) + standing_cost(mover)
}

fn is_held_in_square(player: &Player) -> bool {
    player.has_condition(ConditionKind::Rooted) || player.has_condition(ConditionKind::Chomped)
}

fn half_of(id: StepId, half: Option<MovementHalf>) -> Option<MovementHalf> {
    half.filter(|_| id == StepId::Move)
}

impl Interaction {
    pub(super) fn squares_planned(&self) -> i32 {
        route_squares(&self.waypoints.borrow())
    }

    fn has_waypoints(&self) -> bool {
        !self.waypoints.borrow().is_empty()
    }

    pub(super) fn movement_after_route(&self, game: &Match, mover: &Player) -> i32 {
        movement_started(game, mover) + self.squares_planned()
    }

    fn stands_for_route(&self, player: &Player) -> bool {
        player.is(Status::Active) || (player.is(Status::Prone) && self.has_waypoints())
    }

    pub(super) fn planned_jump_targets(&self, game: &Match, player: &Player) -> Vec<JumpTarget> {
        let mover = with_drive_modifiers(game, player);
        let spent = self.movement_after_route(game, &mover) + JUMP_COST;
        let is_able = self.stands_for_route(player)
            && !is_held_in_square(player)
            && spent <= move_allowance(&mover);
        let actor = self.planned_actor(player);
        let Some(from) = actor.at.filter(|_| is_able) else {
            return Vec::new();
        };
        let args = LegalJumpTargetsArgs {
            player: &actor,
            from,
            players: &board_with(game, &actor),
        };
        legal_jump_targets(&game.format, args)
    }

    fn may_rise_now(&self, game: &Match, player: &Player) -> bool {
        let mover = with_drive_modifiers(game, player);
        player.is(Status::Prone)
            && !self.has_waypoints()
            && movement_started(game, &mover) <= move_allowance(&mover)
    }

    pub(super) fn movement_half(&self, game: &Match) -> Option<MovementHalf> {
        let player = game.find(self.selected.get()?)?;
        let has_move = |steps: &[PlanStep]| steps.iter().any(|step| step.id == StepId::Move);
        if !has_move(&self.steps.borrow()) {
            return None;
        }
        if self.may_rise_now(game, player) {
            return Some(MovementHalf::Standup);
        }
        let targets = self.planned_jump_targets(game, player);
        (!targets.is_empty()).then_some(MovementHalf::Jump)
    }

    pub(super) fn ball_leaver(&self, game: &Match) -> Option<PlayerId> {
        let player = game.find(self.selected.get()?)?;
        may_leave_ball(game, player).then_some(player.id)
    }

    fn steps_to_show(&self) -> Vec<(PlanStep, Option<MovementHalf>)> {
        let game = self.show.live();
        let half = self.movement_half(&game);
        let steps = self.steps.borrow().clone();
        let does_move = steps.iter().any(|step| step.id == StepId::Move);
        let leaves = does_move && self.ball_leaver(&game).is_some();
        steps
            .into_iter()
            .map(|step| (step, half_of(step.id, half)))
            .chain(leaves.then_some((LEAVE_BALL_STEP, None)))
            .collect()
    }

    pub(super) fn show_steps(&self) {
        let steps = self.steps_to_show();
        let shown = steps.iter().map(|(step, half)| (step.id, *half)).collect();
        self.shown_steps.replace(shown);
        let current = if self.is_aiming_jump.get() {
            StepId::Jump
        } else {
            self.step.get().unwrap_or(StepId::Move)
        };
        let steps = steps.into_iter().map(|(step, half)| ActionStep {
            id: step.id,
            label: step.label.into(),
            half,
        });
        self.show.tell(&Event::UpdateActionSteps(UpdateActionSteps {
            current_step: current.word().into(),
            steps: steps.collect(),
        }));
    }

    pub(super) fn sync_steps(&self) {
        if self.steps.borrow().is_empty() {
            return;
        }
        let steps = self.steps_to_show();
        let keys: Vec<StepShown> = steps.iter().map(|(step, half)| (step.id, *half)).collect();
        if *self.shown_steps.borrow() != keys {
            self.show_steps();
        }
    }
}

pub(super) fn board_with<'a>(game: &'a Match, actor: &'a Player) -> Vec<&'a Player> {
    let placed = |player: &'a Player| if player.id == actor.id { actor } else { player };
    game.everyone().map(placed).collect()
}
