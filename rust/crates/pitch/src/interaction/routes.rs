use alloc::{format, string::String, vec::Vec};

use domain::{
    events::{Event, PlanRollKind, RerollableRoll, RoutePreview, RouteRollKind, StepId},
    game::Match,
    ids::PlayerId,
    inducements::souvenir_modifiers::{SouvenirRoll, souvenir_modifier},
    kickoff::{
        drive_effects::with_drive_modifiers, kick_record::kickoff_turn_of,
        kickoff_turn::is_turn_running,
    },
    managers::movement_manager::get_available_movements,
    rules::{
        action_availability::uses_base_move,
        balls::ground_ball,
        jump::RouteStep,
        move_legs::{LegContext, MoveLeg, PlannedPickup, StepRoll, plan_move_legs},
        roll_preview::{PickupTargetArgs, pickup_target, rush_roll_modifier, secure_ball_target},
        secure_ball::is_securing_ball,
    },
    skill::Skill,
    skills::{
        movement::move_allowance,
        reroll_arbiter::{
            TeamRerollKind, next_team_reroll, once_available, skill_reroll_available,
            team_rerolls_left_for, veteran_reroll_available,
        },
    },
    square::Square,
    state::{
        kick::KickoffPlay,
        player::Player,
        words::{Action, Stat},
    },
    validators::{
        jump_reach::MoveReach,
        movement_squares::ReachableSquare,
        movement_validator::{
            FindPathArgs, FindReachableSquaresArgs, MovementResult, find_path,
            find_reachable_squares,
        },
    },
};

use super::{controller::Interaction, movement::movement_started, ownership::is_own_actor};
use crate::ground::{Layer, RouteRoll};

const WIDEST_PITCH: (i8, i8) = (26, 15);

struct Sides<'a> {
    teammates: Vec<&'a Player>,
    opponents: Vec<&'a Player>,
}

fn sides_of<'a>(game: &'a Match, player: &Player) -> Sides<'a> {
    let opponents = game.opponents_of(player.team);
    Sides {
        teammates: game.teammates_of(player.id).collect(),
        opponents: opponents.filter(|rival| rival.at.is_some()).collect(),
    }
}

const fn reroll_skill(kind: PlanRollKind) -> Option<Skill> {
    match kind {
        PlanRollKind::Dodge => Some(Skill::Dodge),
        PlanRollKind::Rush => Some(Skill::SureFeet),
        PlanRollKind::Pickup => Some(Skill::SureHands),
        PlanRollKind::Pass => Some(Skill::Pass),
        PlanRollKind::Catch => Some(Skill::Catch),
        PlanRollKind::Jump
        | PlanRollKind::Barricade
        | PlanRollKind::SecureBall
        | PlanRollKind::Gate
        | PlanRollKind::StandUp
        | PlanRollKind::Throw
        | PlanRollKind::Armour => None,
    }
}

pub(super) fn skill_reroll_for(game: &Match, player: &Player, kind: PlanRollKind) -> Option<Skill> {
    reroll_skill(kind)
        .filter(|skill| player.has(*skill) && skill_reroll_available(game, player.id, *skill))
}

fn team_reroll_source(game: &Match, player: &Player) -> Option<String> {
    next_team_reroll(game, player.team).map(|kind| match kind {
        TeamRerollKind::Free => "Brilliant Coaching".into(),
        TeamRerollKind::Leader => "Leader".into(),
        TeamRerollKind::Team => {
            let left = team_rerolls_left_for(game, player.team);
            format!("team {left} left")
        }
    })
}

pub(super) fn reroll_sources(
    game: &Match,
    player: &Player,
    kinds: impl IntoIterator<Item = PlanRollKind>,
) -> Vec<String> {
    let mut skills: Vec<Skill> = Vec::new();
    let own = kinds
        .into_iter()
        .filter(|kind| *kind != PlanRollKind::Catch);
    for skill in own.filter_map(|kind| skill_reroll_for(game, player, kind)) {
        if !skills.contains(&skill) {
            skills.push(skill);
        }
    }
    let has_pro = player.has(Skill::Pro) && once_available(game, player.id, Skill::Pro);
    let is_veteran = veteran_reroll_available(game, player.id);
    let skills = skills.into_iter().map(|skill| skill.word().into());
    skills
        .chain(team_reroll_source(game, player))
        .chain(has_pro.then(|| "Pro on 3+".into()))
        .chain(is_veteran.then(|| "Veteran".into()))
        .collect()
}

fn planned_pickup(game: &Match, mover: &Player, opponents: &[&Player]) -> Option<PlannedPickup> {
    let square = ground_ball(game).filter(|ball| game.player_at(*ball).is_none())?;
    let args = PickupTargetArgs {
        player: mover,
        square,
        opponents,
    };
    let roll = if is_securing_ball(game, mover.id) {
        StepRoll {
            kind: RouteRollKind::SecureBall,
            target: secure_ball_target(game, &args),
        }
    } else {
        StepRoll {
            kind: RouteRollKind::Pickup,
            target: pickup_target(game, &args),
        }
    };
    Some(PlannedPickup { square, roll })
}

pub(super) fn plan_legs(game: &Match, player: &Player, route: &[RouteStep]) -> Vec<MoveLeg> {
    let Some(start) = player.at else {
        return Vec::new();
    };
    let mover = with_drive_modifiers(game, player);
    let opponents: Vec<&Player> = game.opponents_of(player.team).collect();
    let ctx = LegContext {
        format: &game.format,
        player: &mover,
        opponents: &opponents,
        ma: mover.stats.get(Stat::Ma),
        allowance: move_allowance(&mover),
        used: movement_started(game, &mover),
        rush_modifier: rush_roll_modifier(game, player),
        dodge_modifier: souvenir_modifier(game, player.id, SouvenirRoll::Dodge),
        pickup: planned_pickup(game, &mover, &opponents),
    };
    plan_move_legs(start, route, &ctx)
}

fn does_tackle_deny_dodge(game: &Match, player: &Player, from: Square) -> bool {
    let mut rivals = game.opponents_of(player.team);
    rivals.any(|rival| {
        rival.has_tackle_zone()
            && rival.has(Skill::Tackle)
            && rival.at.is_some_and(|at| at.distance(from) <= 1)
    })
}

fn rerolls_of(
    game: &Match,
    (player, from): (&Player, Square),
    leg: &MoveLeg,
) -> Vec<RerollableRoll> {
    let Some(first) = leg.path.first() else {
        return Vec::new();
    };
    let is_denied = does_tackle_deny_dodge(game, player, from);
    let reroll = |kind: RouteRollKind| {
        let is_lost = kind == RouteRollKind::Dodge && is_denied;
        skill_reroll_for(game, player, kind.into()).filter(|_| !is_lost)
    };
    let rolls = leg.risk.iter().map(|roll| RerollableRoll {
        kind: roll.kind,
        target: roll.target,
        square: first.square,
        reroll: reroll(roll.kind),
    });
    rolls.collect()
}

pub(super) fn route_rerolls(
    game: &Match,
    player: &Player,
    route: &[RouteStep],
) -> Vec<RerollableRoll> {
    let Some(mut from) = player.at else {
        return Vec::new();
    };
    let mut rolls = Vec::new();
    for leg in plan_legs(game, player, route) {
        rolls.extend(rerolls_of(game, (player, from), &leg));
        from = leg.path.last().map_or(from, |step| step.square);
    }
    rolls
}

const fn tag_of(roll: &RerollableRoll) -> RouteRoll {
    RouteRoll {
        kind: roll.kind,
        square: roll.square,
        target: roll.target,
        can_reroll: roll.reroll.is_some(),
    }
}

fn movement_left(game: &Match, player: &Player) -> i32 {
    let mover = with_drive_modifiers(game, player);
    (mover.stats.get(Stat::Ma) - movement_started(game, &mover)).max(0)
}

fn tackle_zone_squares(game: &Match, player: &Player) -> Vec<Square> {
    let (cols, rows) = WIDEST_PITCH;
    let is_near = |square: &Square| (0..cols).contains(&square.x) && (0..rows).contains(&square.y);
    let rivals = game.opponents_of(player.team);
    let zones = rivals.filter(|rival| rival.has_tackle_zone());
    zones
        .filter_map(|rival| rival.at)
        .flat_map(Square::around)
        .filter(is_near)
        .collect()
}

fn moves_by_routes(mode: Option<Action>) -> bool {
    mode.is_none_or(|mode| {
        matches!(
            mode,
            Action::Move | Action::Blitz | Action::Handoff | Action::Foul | Action::SecureBall
        )
    })
}

fn is_one_square_turn(game: &Match) -> bool {
    kickoff_turn_of(game).is_some_and(|turn| matches!(turn.play, KickoffPlay::OneSquare(_)))
}

impl Interaction {
    pub(super) fn find_leg(&self, game: &Match, player: &Player, to: Square) -> MovementResult {
        let mut runner = with_drive_modifiers(game, player).into_owned();
        runner.at = self.plan_end(player);
        let sides = sides_of(game, player);
        let args = FindPathArgs {
            player: &runner,
            target: to,
            opponents: &sides.opponents,
            teammates: &sides.teammates,
            movement_used: game.turn.movement_used.count(player.id) + self.squares_planned(),
        };
        find_path(&game.format, args)
    }

    pub(super) fn add_waypoint(&self, square: Square, shown: &Match) {
        let game = self.show.live();
        let Some(player) = self.selected_on(&game) else {
            return;
        };
        let found = self.find_leg(&game, player, square);
        if !found.valid {
            return self.notify("Out of reach");
        }
        let steps = found.path.iter().map(RouteStep::from);
        self.waypoints.borrow_mut().extend(steps);
        self.draw_current_path();
        self.visualize_on(shown, player.id);
    }

    fn paint_route(
        &self,
        game: &Match,
        player: &Player,
        route: &[RouteStep],
    ) -> Vec<RerollableRoll> {
        let start = player.at.map(RouteStep::to);
        let full: Vec<RouteStep> = start.into_iter().chain(route.iter().copied()).collect();
        let rolls = route_rerolls(game, player, route);
        let tags: Vec<RouteRoll> = rolls.iter().map(tag_of).collect();
        self.pitch
            .draw_movement_path(&full, &tags, movement_left(game, player));
        rolls
    }

    fn draw_planned_route(&self, game: &Match, player: &Player, route: &[RouteStep]) {
        let rolls = self.paint_route(game, player, route);
        let kinds = rolls.iter().map(|roll| roll.kind.into());
        self.show.tell(&Event::RoutePreview(Some(RoutePreview {
            movement_left: movement_left(game, player),
            risky_steps: i32::try_from(rolls.len()).unwrap_or(i32::MAX),
            rerolls: reroll_sources(game, player, kinds),
            rolls,
        })));
    }

    pub(super) fn paint_planned_route(&self, player: PlayerId, route: &[RouteStep]) {
        let game = self.show.live();
        if let Some(player) = game.find(player).filter(|player| player.at.is_some()) {
            self.paint_route(&game, player, route);
        }
    }

    pub(super) fn draw_current_path(&self) {
        let Some(player) = self.selected.get() else {
            return;
        };
        let game = self.show.live();
        let route = self.waypoints.borrow().clone();
        if let Some(player) = game.find(player).filter(|player| player.at.is_some()) {
            self.draw_planned_route(&game, player, &route);
        }
        self.publish_plan();
    }

    pub(super) fn draw_path(&self, square: Square) {
        let game = self.show.live();
        let player = self.selected.get().and_then(|player| game.find(player));
        let Some(player) = player.filter(|player| player.at.is_some()) else {
            return;
        };
        if game.active_team != Some(player.team) {
            return;
        }
        let found = self.find_leg(&game, player, square);
        let mut route = self.waypoints.borrow().clone();
        if found.valid {
            route.extend(found.path.iter().map(RouteStep::from));
        } else if route.is_empty() {
            return self.pitch.clear_path();
        }
        self.draw_planned_route(&game, player, &route);
    }

    fn reachable(&self, game: &Match, (player, mover): (&Player, &Player)) -> Vec<ReachableSquare> {
        let Some(last) = self.last_waypoint() else {
            return get_available_movements(game, player, MoveReach::Walk);
        };
        let left = (move_allowance(mover) - self.movement_after_route(game, mover)).max(0);
        let (mut runner, sides) = (mover.clone(), sides_of(game, player));
        runner.at = Some(last);
        let args = FindReachableSquaresArgs {
            player: &runner,
            opponents: &sides.opponents,
            teammates: &sides.teammates,
        };
        let mut reachable = find_reachable_squares(&game.format, args);
        reachable.retain(|reached| reached.cost <= left);
        reachable
    }

    fn draw_move_range(&self, game: &Match, player: &Player) {
        let mover = with_drive_modifiers(game, player);
        let used = self.movement_after_route(game, &mover);
        let reachable = self.reachable(game, (player, &mover));
        let safe = (mover.stats.get(Stat::Ma) - used).max(0);
        let sprints = reachable.iter().filter(|reached| reached.cost > safe);
        let sprints: Vec<Square> = sprints.map(|reached| reached.square).collect();
        let reachable: Vec<Square> = reachable.iter().map(|reached| reached.square).collect();
        self.pitch.draw_range_overlay(&reachable);
        self.pitch.draw_sprint_risks(&sprints);
    }

    fn is_aiming(&self) -> bool {
        let is_throwing = matches!(self.mode.get(), Some(Action::Pass | Action::ThrowTeamMate));
        let step = self.step.get();
        (is_throwing && step != Some(StepId::Move)) || step == Some(StepId::LeaveBall)
    }

    pub(super) fn refresh_player_visualization(&self, player: PlayerId) {
        self.visualize_on(&self.board(), player);
    }

    pub(super) fn visualize_on(&self, game: &Match, player: PlayerId) {
        let Some(player) = game.find(player) else {
            return;
        };
        self.sync_steps();
        if !is_own_actor(game, player) {
            return;
        }
        if self.mode.get() == Some(Action::BallAndChain) || self.is_aiming() {
            self.pitch.clear_layer(Layer::RangeOverlay);
            self.pitch.clear_layer(Layer::SprintRisk);
        } else {
            self.draw_move_range(game, player);
        }
        self.pitch
            .draw_tackle_zones(&tackle_zone_squares(game, player));
    }

    fn are_routes_in_mode(&self) -> bool {
        let mode = self.mode.get();
        let is_moving = self.step.get() == Some(StepId::Move);
        moves_by_routes(mode) || (is_moving && mode.is_some_and(uses_base_move))
    }

    fn are_routes_closed(&self, game: &Match) -> bool {
        self.is_busy.get()
            || game.pending.is_some()
            || !self.may_act()
            || !is_turn_running(game)
            || is_one_square_turn(game)
            || !self.are_routes_in_mode()
    }

    fn owns_route(&self, game: &Match, player: &Player) -> bool {
        let is_chosen = Some(player.id) == self.selected.get();
        is_own_actor(game, player)
            && (is_chosen || self.mode.get().is_none())
            && self.show.viewer().coaches(player.team)
    }

    pub(super) fn route_owner_at(&self, square: Square) -> Option<PlayerId> {
        let game = self.show.live();
        if self.are_routes_closed(&game) {
            return None;
        }
        if self.last_waypoint() == Some(square) && self.selected.get().is_some() {
            return self.selected.get();
        }
        let there = game.player_at(square);
        there
            .filter(|player| self.owns_route(&game, player))
            .map(|player| player.id)
    }

    fn rewind_route(&self, (player, start): (PlayerId, Square), to: Square) -> bool {
        if start == to {
            self.clear_waypoints();
            self.clear_roll_previews();
            self.pitch.clear_path();
            self.refresh_player_visualization(player);
            self.publish_plan();
            return true;
        }
        let back = {
            let route = self.waypoints.borrow();
            route.iter().position(|step| step.square == to)
        };
        let Some(back) = back else {
            return false;
        };
        self.waypoints.borrow_mut().truncate(back.saturating_add(1));
        self.draw_current_path();
        self.refresh_player_visualization(player);
        true
    }

    fn extend_route(&self, (start, to): (Square, Square), shown: &Match) {
        self.is_aiming_jump.set(false);
        let route = self.waypoints.borrow().clone();
        let before = route.iter().rev().nth(1).map_or(start, |step| step.square);
        if !route.is_empty() && before.is_beside(to) {
            self.waypoints.borrow_mut().pop();
        }
        self.add_waypoint(to, shown);
        if self.waypoints.borrow().len() < route.len() {
            self.waypoints.replace(route);
        }
    }

    pub(super) fn drag_route(&self, to: Square) {
        let game = self.show.live();
        let player = self.selected.get().and_then(|player| game.find(player));
        let Some((player, start)) = player.and_then(|player| Some((player.id, player.at?))) else {
            return;
        };
        if self.last_waypoint().unwrap_or(start) == to
            || self.rewind_route((player, start), to)
            || game.player_at(to).is_some()
        {
            return;
        }
        if self.declare_move_if_none(player, self.planned_action_for(player)) {
            self.extend_route((start, to), &game);
        }
    }
}
