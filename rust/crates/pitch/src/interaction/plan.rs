use domain::{
    controllers::pass_controller::range_value,
    events::{FinishPick, StepId},
    game::Match,
    ids::PlayerId,
    rules::jump::RouteStep,
    service::dispatch::has_used_blitz_block,
    skill::Skill,
    square::Square,
    state::{
        player::Player,
        words::{Action, BlockReplacement},
    },
    validators::movement_validator::MovementResult,
};

use super::{
    controller::Interaction,
    ownership::{is_downed, is_standing_opponent},
    state::{Click, FinishKey, FinishKind, PlanFinish},
};

const COST_OF_A_ROLL: usize = 100;

pub(super) fn hail_mary_throw(passer: &Player, aim: Square, pick: FinishPick) -> bool {
    let is_far = |from| range_value(from, aim).is_none();
    passer.has(Skill::HailMaryPass)
        && passer
            .at
            .is_some_and(|from| pick == FinishPick::HailMary || is_far(from))
}

pub(super) fn plans_before_declaring(
    action: Action,
    replacement: Option<BlockReplacement>,
) -> bool {
    let is_planned = matches!(
        action,
        Action::Move
            | Action::Block
            | Action::Blitz
            | Action::Pass
            | Action::Handoff
            | Action::Foul
            | Action::SecureBall
            | Action::ThrowTeamMate
    );
    is_planned && replacement.is_none()
}

fn is_blitz_target(game: &Match, actor: &Player, target: &Player) -> bool {
    is_standing_opponent(actor, target) && !has_used_blitz_block(game, actor.id)
}

fn route_score(route: &MovementResult) -> usize {
    route
        .rolls
        .len()
        .saturating_mul(COST_OF_A_ROLL)
        .saturating_add(route.path.len())
}

impl Interaction {
    pub(super) fn planned_action_for(&self, player: PlayerId) -> Option<Action> {
        let planned = self.undeclared.get();
        let planned = planned.filter(|_| self.selected.get() == Some(player));
        planned.map_or_else(|| self.action_of(player), |planned| Some(planned.action))
    }

    pub(super) const fn finish_key(&self) -> FinishKey {
        (self.selected.get(), self.mode.get())
    }

    pub(super) fn current_finish(&self) -> Option<PlanFinish> {
        let key = self.finish_key();
        self.finish.get().filter(|finish| finish.key == key)
    }

    pub(super) fn plan_end(&self, player: &Player) -> Option<Square> {
        self.last_waypoint().or(player.at)
    }

    pub(super) fn planned_actor(&self, player: &Player) -> Player {
        let mut actor = player.clone();
        actor.at = self.plan_end(player);
        actor
    }

    fn blitz_finish(&self, game: &Match, (actor, target): (&Player, &Player)) -> bool {
        self.replacement.get().is_none() && is_blitz_target(game, actor, target)
    }

    fn mate_throw_finish(&self, target: Option<PlayerId>) -> bool {
        self.step.get() == Some(StepId::Throw)
            && self.team_mate.get().is_some()
            && target != self.team_mate.get()
    }

    pub(super) fn finish_kind_at(&self, game: &Match, click: Click) -> Option<FinishKind> {
        let (mode, actor) = (self.mode.get()?, game.find(self.selected.get()?)?);
        if click.player == Some(actor.id) {
            return None;
        }
        let target = click.player.and_then(|player| game.find(player));
        let is_mate = target.is_some_and(|target| target.team == actor.team);
        let is_at = |step| self.step.get() == Some(step);
        let is_foul = || target.is_some_and(|target| !is_mate && is_downed(target));
        let is_block = || target.is_some_and(|target| self.blitz_finish(game, (actor, target)));
        let (kind, is_open) = match mode {
            Action::Pass => (FinishKind::Pass, is_at(StepId::Pass) || is_mate),
            Action::ThrowBomb => (FinishKind::Bomb, is_at(StepId::Bomb)),
            Action::Handoff => (FinishKind::Handoff, is_mate),
            Action::Blitz => (FinishKind::Block, is_block()),
            Action::Foul => (FinishKind::Foul, is_foul()),
            Action::ThrowTeamMate => (
                FinishKind::ThrowTeamMate,
                self.mate_throw_finish(click.player),
            ),
            Action::Move
            | Action::Block
            | Action::MultipleBlock
            | Action::Punt
            | Action::SecureBall
            | Action::Special
            | Action::Stab
            | Action::BreatheFire
            | Action::Vomit
            | Action::Gaze
            | Action::Chomp
            | Action::Chainsaw
            | Action::BallAndChain
            | Action::Forgoe => return None,
        };
        is_open.then_some(kind)
    }

    fn best_route_next_to(
        &self,
        game: &Match,
        (player, target): (&Player, Square),
    ) -> Option<MovementResult> {
        let is_free = |square: Square| {
            let there = game.player_at(square);
            game.format.layout.is_inside(square) && there.is_none_or(|there| there.id == player.id)
        };
        target
            .around()
            .filter(|square| is_free(*square))
            .map(|square| self.find_leg(game, player, square))
            .filter(|route| route.valid && !route.path.is_empty())
            .min_by_key(route_score)
    }

    pub(super) fn reach_next_to(&self, game: &Match, target: Square) -> bool {
        let player = self.selected.get().and_then(|player| game.find(player));
        let Some(player) = player else {
            return false;
        };
        let end = self.plan_end(player);
        if end.is_some_and(|end| end.is_beside(target)) {
            return true;
        }
        let Some(route) = self.best_route_next_to(game, (player, target)) else {
            self.notify("No route reaches them this turn.");
            return false;
        };
        let steps = route.path.iter().map(RouteStep::from);
        let steps = steps.map(|step| RouteStep::to(step.square));
        self.waypoints.borrow_mut().extend(steps);
        self.draw_current_path();
        true
    }
}
