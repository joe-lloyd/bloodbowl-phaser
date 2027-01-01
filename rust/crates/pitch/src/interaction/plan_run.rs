use alloc::{format, rc::Rc, string::String, vec::Vec};

use domain::{
    commands::{Command, DeclareAction, Jump, Move, StandUp},
    events::{Event, FinishPick, PlayerMovedInAction},
    game::Match,
    ids::PlayerId,
    kickoff::kickoff_turn::is_turn_running,
    rules::{
        handoff::{NOT_ADJACENT, handoff_target_refusal_reason},
        jump::RouteStep,
        move_legs::{MoveLeg, Stride},
        throw_teammate::is_throw_teammate_in_range,
    },
    service::activation::{can_activate, has_player_acted},
    square::Square,
    state::words::Status,
};

use super::{
    confirmations::{Reply, climb_request},
    controller::Interaction,
    ownership::is_same_turn,
    routes::plan_legs,
    state::{Click, FinishKind, PlanFinish},
};

const TOO_FAR: &str = "Out of range — a team-mate can only be thrown to Quick or Short range!";

#[derive(Clone, Debug, PartialEq, Eq)]
enum Walk {
    Cancelled,
    Stopped,
    Complete,
    Paused(Vec<RouteStep>),
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Settled {
    Stopped,
    Complete,
    Paused,
}

#[derive(Clone, Debug, PartialEq, Eq)]
enum Halted {
    Declined,
    Refused(String),
}

struct RunningPlan {
    player: PlayerId,
    route: Vec<RouteStep>,
    finish: Option<PlanFinish>,
}

fn is_still_acting(game: &Match, player: PlayerId) -> bool {
    is_turn_running(game) && !has_player_acted(game, player)
}

fn has_arrived(game: &Match, player: PlayerId, end: Square) -> bool {
    let is_there = game
        .find(player)
        .is_some_and(|player| player.is(Status::Active) && player.at == Some(end));
    is_there && is_still_acting(game, player)
}

fn finish_target(game: &Match, finish: PlanFinish) -> Option<Click> {
    let Some(target) = finish.target else {
        return Some(Click {
            square: finish.at,
            player: game.player_at(finish.at).map(|player| player.id),
        });
    };
    let square = game.find(target)?.at?;
    Some(Click {
        square,
        player: Some(target),
    })
}

impl Interaction {
    fn refuses_target(&self, game: &Match, click: Click) -> bool {
        let find = |player: Option<PlayerId>| player.and_then(|player| game.find(player));
        let Some((hander, mate)) = find(self.selected.get()).zip(find(click.player)) else {
            return false;
        };
        let reason = handoff_target_refusal_reason(&self.planned_actor(hander), mate);
        let reason = reason.filter(|reason| *reason != NOT_ADJACENT);
        if let Some(reason) = reason {
            self.notify(format!("Cannot hand off to {}: {reason}.", mate.name()));
        }
        reason.is_some()
    }

    fn refuses_aim(&self, game: &Match, aim: Square) -> bool {
        let thrower = self.selected.get().and_then(|player| game.find(player));
        let from = thrower.and_then(|thrower| self.plan_end(thrower));
        let is_too_far =
            from.is_some_and(|from| !is_throw_teammate_in_range(&game.format, from, aim));
        if is_too_far {
            self.notify(TOO_FAR);
        }
        is_too_far
    }

    fn show_finish_step(&self, kind: FinishKind) {
        let is_listed = |id| self.steps.borrow().iter().any(|step| step.id == id);
        let step = kind.step().filter(|step| is_listed(*step));
        if step.is_none() || self.step.get() == step {
            return;
        }
        self.step.set(step);
        self.show_steps();
        if let Some(player) = self.selected.get() {
            self.refresh_player_visualization(player);
        }
    }

    pub(super) fn plan_finish_at(self: &Rc<Self>, game: &Match, kind: FinishKind, click: Click) {
        if self
            .current_finish()
            .is_some_and(|finish| finish.at == click.square)
        {
            return self.start_plan();
        }
        let is_refused = (kind == FinishKind::Handoff && self.refuses_target(game, click))
            || (kind == FinishKind::ThrowTeamMate && self.refuses_aim(game, click.square))
            || (kind.needs_contact() && !self.reach_next_to(game, click.square));
        if is_refused {
            return;
        }
        self.is_aiming_jump.set(false);
        self.finish.set(Some(PlanFinish {
            kind,
            key: self.finish_key(),
            at: click.square,
            target: click.player,
            pick: FinishPick::Plain,
        }));
        self.show_finish_step(kind);
        self.preview_square(click.square);
        self.publish_plan();
    }

    pub(super) fn pick_finish(&self, pick: FinishPick) {
        let finish = self.current_finish().filter(|_| !self.is_busy.get());
        let Some(finish) = finish else {
            return;
        };
        self.finish.set(Some(PlanFinish { pick, ..finish }));
        self.preview_square(finish.at);
        self.publish_plan();
    }

    fn stop_plan(&self, player: PlayerId, why: impl Into<String>) {
        self.notify(why);
        self.clear_waypoints();
        self.pitch.clear_path();
        let game = self.show.live();
        let is_acting = self.selected.get() == Some(player)
            && can_activate(&game, player)
            && !has_player_acted(&game, player);
        if !is_acting {
            return self.deselect_player();
        }
        self.refresh_player_visualization(player);
        self.publish_plan();
    }

    pub(super) async fn declare_planned(&self, player: PlayerId) -> bool {
        let Some(planned) = self.undeclared.take() else {
            return true;
        };
        let declaration = Command::DeclareAction(DeclareAction {
            against: planned.against,
            team_mate_mode: planned.team_mate_mode,
            ..DeclareAction::of(player, planned.action)
        });
        self.is_busy.set(true);
        let declared = self.run(&declaration).await;
        self.is_busy.set(false);
        if declared.is_err() {
            self.stop_plan(player, format!("Cannot declare {} now.", planned.action));
            return false;
        }
        let is_passed = self.settle_activation_roll(player, planned.action).await;
        if is_passed {
            self.publish_plan();
        } else {
            self.stop_plan(player, "The activation roll changed the plan.");
        }
        is_passed
    }

    fn is_status(&self, player: PlayerId, status: Status) -> bool {
        let game = self.show.live();
        game.find(player).is_some_and(|player| player.is(status))
    }

    async fn stand_planned(&self, player: PlayerId) -> bool {
        self.is_busy.set(true);
        let risen = self.run(&Command::StandUp(StandUp { player })).await;
        self.is_busy.set(false);
        if let Err(reason) = risen {
            self.stop_plan(player, format!("Cannot stand up: {reason}"));
            return false;
        }
        self.after_move(player, Vec::new());
        self.is_status(player, Status::Active)
    }

    pub(super) fn after_move(&self, player: PlayerId, remaining: Vec<RouteStep>) {
        if !is_still_acting(&self.show.live(), player) {
            if self.selected.get() == Some(player) {
                self.deselect_player();
            }
            return;
        }
        self.has_moved_in_action.set(true);
        self.show
            .tell(&Event::PlayerMovedInAction(PlayerMovedInAction { player }));
        self.waypoints.replace(remaining);
        if !self.is_route_held.get() {
            self.pitch.clear_path();
        }
        self.refresh_player_visualization(player);
        self.publish_plan();
    }

    async fn leg_path(&self, player: PlayerId, leg: &MoveLeg) -> Option<Vec<RouteStep>> {
        self.dice_landed().await;
        let Stride::Climb(climb) = &leg.stride else {
            return Some(leg.path.clone());
        };
        let game = self.show.live();
        let request = climb_request(game.find(player)?, climb);
        let reckless = match self.confirmations.choose("climb", request).await {
            Reply::Cancel => return None,
            Reply::Confirm => None,
            Reply::Alternative => Some(true),
        };
        let path = leg.path.iter();
        Some(path.map(|step| RouteStep { reckless, ..*step }).collect())
    }

    async fn take_leg(&self, player: PlayerId, leg: &MoveLeg) -> Result<(), Halted> {
        let path = self.leg_path(player, leg).await.ok_or(Halted::Declined)?;
        let landing = path.first().filter(|_| leg.stride == Stride::Jump);
        let command = match landing {
            Some(step) => Command::Jump(Jump {
                player,
                x: step.square.column(),
                y: step.square.row(),
            }),
            None => Command::Move(Move {
                player,
                path: path.into_iter().map(RouteStep::walk).collect(),
            }),
        };
        self.run(&command).await.map_err(Halted::Refused)
    }

    async fn settle_leg(&self, (player, before): (PlayerId, &Match), leg: &MoveLeg) -> Settled {
        let was_asked = self.show.live().pending.is_some();
        self.flow_idle().await;
        self.scene.player_settled(player).await;
        let game = self.show.live();
        let end = leg.path.last().map(|step| step.square);
        let is_there = end.is_some_and(|end| has_arrived(&game, player, end));
        if !is_there || game.turns.turnover || !is_same_turn(before, &game) {
            return Settled::Stopped;
        }
        if !was_asked {
            return Settled::Complete;
        }
        if game.active_as(player).is_none() {
            return Settled::Stopped;
        }
        Settled::Paused
    }

    async fn walk_route(&self, player: PlayerId, route: &[RouteStep]) -> Result<Walk, String> {
        let mut rest = route;
        while !rest.is_empty() {
            let game = self.show.live();
            let mover = game.find(player);
            let leg = mover.and_then(|mover| plan_legs(&game, mover, rest).into_iter().next());
            let Some(leg) = leg else {
                return Ok(Walk::Stopped);
            };
            match self.take_leg(player, &leg).await {
                Ok(()) => {}
                Err(Halted::Refused(reason)) => return Err(reason),
                Err(Halted::Declined) if rest.len() == route.len() => return Ok(Walk::Cancelled),
                Err(Halted::Declined) => return Ok(Walk::Stopped),
            }
            let settled = self.settle_leg((player, &game), &leg).await;
            rest = rest.get(leg.path.len()..).unwrap_or_default();
            match settled {
                Settled::Stopped => return Ok(Walk::Stopped),
                Settled::Paused => return Ok(Walk::Paused(rest.to_vec())),
                Settled::Complete => {}
            }
        }
        Ok(Walk::Complete)
    }

    async fn walk_planned(&self, plan: &RunningPlan) -> bool {
        let player = plan.player;
        self.is_busy.set(true);
        self.paint_planned_route(player, &plan.route);
        self.clear_waypoints();
        self.clear_roll_previews();
        let walked = self.walk_route(player, &plan.route).await;
        self.is_busy.set(false);
        if let Err(reason) = &walked {
            self.stop_plan(player, format!("Cannot move: {reason}"));
        }
        if !self.is_route_held.get() {
            self.pitch.clear_path();
        }
        let is_chosen = self.selected.get() == Some(player);
        match walked {
            Ok(walked) if is_chosen => self.finish_walk((player, plan.finish), walked),
            Ok(_) | Err(_) => false,
        }
    }

    fn finish_walk(&self, (player, finish): (PlayerId, Option<PlanFinish>), walked: Walk) -> bool {
        match walked {
            Walk::Cancelled => {
                self.refresh_player_visualization(player);
                self.publish_plan();
                false
            }
            Walk::Paused(remaining) => {
                self.is_route_held.set(false);
                self.finish.set(finish);
                self.after_move(player, remaining);
                self.preview_aim();
                false
            }
            Walk::Stopped => {
                self.after_move(player, Vec::new());
                false
            }
            Walk::Complete => {
                self.after_move(player, Vec::new());
                true
            }
        }
    }

    async fn finish_planned(&self, player: PlayerId, finish: PlanFinish) {
        self.clear_roll_previews();
        let game = self.show.live();
        let from = game.find(player).and_then(|player| player.at);
        let is_reached = |click: &Click| {
            !finish.kind.needs_contact() || from.is_some_and(|from| from.is_beside(click.square))
        };
        let click = finish_target(&game, finish).filter(is_reached);
        let Some(click) = click else {
            let why = "The target moved out of reach. Pick a new one.";
            return self.stop_plan(player, why);
        };
        self.finish_with(finish, click).await;
    }

    fn ready_to_go(&self) -> Option<PlayerId> {
        let player = self.selected.get()?;
        if self.is_busy.get() || !self.may_act() {
            return None;
        }
        let game = self.show.live();
        if game.active_as(player).is_none() && has_player_acted(&game, player) {
            self.drop_finish();
            self.stop_plan(player, "This player has already acted this turn.");
            return None;
        }
        if let Some(problem) = self.plan_problem() {
            self.notify(problem);
            return None;
        }
        Some(player)
    }

    async fn run_plan(&self, plan: RunningPlan) {
        let player = plan.player;
        if !self.declare_planned(player).await
            || (!plan.route.is_empty() && !self.walk_planned(&plan).await)
        {
            return;
        }
        let Some(finish) = plan.finish else {
            return;
        };
        if self.is_status(player, Status::Prone) && !self.stand_planned(player).await {
            return;
        }
        self.finish_planned(player, finish).await;
    }

    pub(super) fn start_plan(self: &Rc<Self>) {
        let this = Rc::clone(self);
        self.spawn(async move { this.go_plan().await });
    }

    pub(super) async fn go_plan(&self) {
        let Some(player) = self.ready_to_go() else {
            return;
        };
        let finish = self.current_finish();
        let route = self.waypoints.borrow().clone();
        self.drop_finish();
        self.is_aiming_jump.set(false);
        let is_held = !route.is_empty() && finish.is_some_and(|finish| finish.kind.is_throw());
        self.is_route_held.set(is_held);
        self.run_plan(RunningPlan {
            player,
            route,
            finish,
        })
        .await;
        if self.is_route_held.replace(false) {
            self.pitch.clear_path();
        }
    }

    pub(super) fn clear_plan(&self) {
        let player = self.selected.get().filter(|_| !self.is_busy.get());
        let Some(player) = player else {
            return;
        };
        let has_finish = self.current_finish().is_some();
        let is_bare = self.waypoints.borrow().is_empty() && !has_finish;
        if self.undeclared.get().is_some() && is_bare {
            return self.cancel_action();
        }
        self.is_aiming_jump.set(false);
        if has_finish {
            self.drop_finish();
            self.clear_roll_previews();
            self.pitch.clear_hover();
            self.pitch.clear_pass_visualization();
        } else {
            self.clear_waypoints();
            self.clear_roll_previews();
            self.pitch.clear_path();
            self.refresh_player_visualization(player);
        }
        self.publish_plan();
    }
}
