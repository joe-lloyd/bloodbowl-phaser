use alloc::{rc::Rc, string::String, vec::Vec};
use core::cell::{Cell, RefCell};

use domain::{
    events::{CameraChooseNextPlayer, CameraReset, Event, KickoffEventStepStarted},
    game::Match,
    ids::{PlayerId, TeamId},
    json::Json,
    kickoff::{kick_record::kickoff_turn_of, kickoff_turn::is_turn_running},
    managers::movement_manager::get_available_movements,
    rules::{pass_range::range_value, throw_teammate::short_throw_aims},
    square::Square,
    state::{
        kick::KickoffPlay,
        player::Player,
        questions::{InterceptionQuestion, Pending, Question},
        words::{Action, Phase, Status},
    },
    validators::jump_reach::MoveReach,
    variants::Span,
};

use crate::{
    ball::Ball,
    camera::{CameraController, FIT_MS, MOVE_MS, TEAM_MS},
    ground::Grounds,
    interaction::Interaction,
    iso::grid_to_pixel,
    players::Players,
    show::{Show, on},
    stage::{Node, Point},
};

const OPENING_MOVE_MS: f64 = 900.0;
const RESET_MS: f64 = 800.0;
const PASS_STEP: &str = "pass";
const THROW_STEP: &str = "throw";
const INTERCEPTION: &str = "interception";

pub struct Scene {
    pub camera: Rc<CameraController>,
    pub grounds: Grounds,
    pub players: Rc<Players>,
    pub ball: Rc<Ball>,
    pub interaction: Rc<Interaction>,
}

pub struct MatchCamera {
    show: Show,
    scene: Scene,
    next_choice: RefCell<Option<CameraChooseNextPlayer>>,
    aiming_step: RefCell<Option<String>>,
    previous_team: Cell<Option<TeamId>>,
    is_choosing_interceptor: Cell<bool>,
    was_restored: Cell<bool>,
}

fn squares_of(game: &Match, players: &[PlayerId]) -> Vec<Square> {
    let square = |id: &PlayerId| game.find(*id)?.at;
    players.iter().filter_map(square).collect()
}

fn with_push_square(pair: Vec<Square>) -> Vec<Square> {
    let [attacker, defender] = pair.as_slice() else {
        return pair;
    };
    let behind = Square::of(
        2 * defender.column() - attacker.column(),
        2 * defender.row() - attacker.row(),
    );
    pair.iter().copied().chain([behind]).collect()
}

fn can_act(game: &Match, player: &Player) -> bool {
    (player.is(Status::Active) || player.is(Status::Prone))
        && !game.turn.activated.contains(&player.id)
}

fn squares_where(game: &Match, is_wanted: impl Fn(&Player) -> bool) -> Vec<Square> {
    let is_inside = |square: &Square| game.format.layout.is_inside(*square);
    game.everyone()
        .filter(|player| is_wanted(player))
        .filter_map(|player| player.at.filter(is_inside))
        .collect()
}

fn milliseconds(duration: Option<&Json>) -> f64 {
    let whole = duration.and_then(Json::whole).filter(|whole| *whole != 0);
    whole
        .and_then(|whole| i32::try_from(whole).ok())
        .map_or(RESET_MS, f64::from)
}

fn is_in_kickoff_step(game: &Match) -> bool {
    matches!(game.pending, Some(Pending::KickoffEvent(_))) || steps_one_square(game)
}

fn steps_one_square(game: &Match) -> bool {
    kickoff_turn_of(game).is_some_and(|turn| matches!(turn.play, KickoffPlay::OneSquare(_)))
}

impl MatchCamera {
    pub fn follow(show: &Show, scene: Scene) {
        let follower = Rc::new(Self {
            show: show.clone(),
            scene,
            next_choice: RefCell::default(),
            aiming_step: RefCell::default(),
            previous_team: Cell::new(show.seen().active_team),
            is_choosing_interceptor: Cell::default(),
            was_restored: Cell::default(),
        });
        follower.listen_to_balls();
        follower.listen_to_players();
        follower.listen_to_the_opening();
        follower.listen_to_blocks();
        follower.listen_to_turns();
        follower.listen_to_choices();
    }

    fn is_phone(&self) -> bool {
        self.show.device().is_phone
    }

    fn is_setting_up(&self) -> bool {
        self.show.seen().phase == Phase::Setup
    }

    fn listen_to_balls(self: &Rc<Self>) {
        let show = &self.show;
        let this = Rc::clone(self);
        on!(show, CameraFollow, Event::DecisionRequested(Question::Interception(asked)) => {
            this.show_interceptors(asked);
        });
        let this = Rc::clone(self);
        on!(show, CameraFollow, Event::DecisionResolved(answer) => {
            if answer.kind == INTERCEPTION {
                this.is_choosing_interceptor.set(false);
            }
        });
        let this = Rc::clone(self);
        on!(show, CameraFollow, Event::InterceptionAttempted(attempt) => {
            let square = this.show.seen().find(attempt.interceptor).and_then(|player| player.at);
            if let Some(square) = square {
                this.scene.camera.focus_square(square, MOVE_MS);
            }
        });
        let this = Rc::clone(self);
        on!(show, CameraFollow, Event::CameraTrackBall(track) => this.track(track.player));
        let this = Rc::clone(self);
        on!(show, CameraFollow, Event::CameraReset(CameraReset { duration }) => {
            this.scene.camera.release();
            this.scene.camera.overview(milliseconds(duration.as_ref()));
        });
    }

    fn show_interceptors(&self, asked: &InterceptionQuestion) {
        self.is_choosing_interceptor.set(true);
        let candidates: Vec<PlayerId> = asked.candidates.iter().map(|one| one.player).collect();
        self.scene.camera.release();
        let squares = squares_of(&self.show.seen(), &candidates);
        self.scene.camera.focus_squares(&squares, MOVE_MS);
    }

    fn track(&self, player: Option<PlayerId>) {
        if self.is_choosing_interceptor.get() {
            return;
        }
        let sprite = |player| self.scene.players.sprite(player);
        let target: Option<Node> = match player {
            Some(player) => sprite(player).map(|sprite| sprite.node()),
            None => self.scene.ball.node(),
        };
        if let Some(target) = target {
            self.scene.camera.follow(target);
        }
    }

    fn listen_to_players(self: &Rc<Self>) {
        let show = &self.show;
        let this = Rc::clone(self);
        on!(show, CameraFollow, Event::PlayerSelected(selected) => {
            if let Some(player) = &selected.player {
                this.next_choice.take();
                this.show_selected(player);
            }
        });
        let this = Rc::clone(self);
        on!(show, CameraFollow, Event::KickoffEventStepStarted(step) => {
            this.show_kickoff_event(step);
        });
        let this = Rc::clone(self);
        on!(show, CameraFollow, Event::PlayerMoved(moved) => {
            let is_busy = this.is_setting_up() || this.is_choosing_interceptor.get();
            if !is_busy && !steps_one_square(&this.show.seen()) {
                this.frame_reach(moved.player, moved.to, OPENING_MOVE_MS);
            }
        });
    }

    fn show_selected(&self, player: &Player) {
        let game = self.show.seen();
        let is_busy = self.is_setting_up() || self.is_choosing_interceptor.get();
        let Some(square) = player.at.filter(|_| !is_busy) else {
            return;
        };
        if is_in_kickoff_step(&game) {
            return;
        }
        self.scene.camera.release();
        if is_turn_running(&game) {
            self.frame_reach(player.id, square, MOVE_MS);
        } else {
            self.scene.camera.overview(MOVE_MS);
        }
    }

    fn frame_reach(&self, player: PlayerId, from: Square, duration: f64) {
        let game = self.show.seen();
        let reach = game
            .find(player)
            .map(|player| get_available_movements(&game, player, MoveReach::Walk));
        let reach = reach.into_iter().flatten().map(|reached| reached.square);
        let squares: Vec<Square> = [from].into_iter().chain(reach).collect();
        self.scene.camera.focus_squares(&squares, duration);
    }

    fn show_kickoff_event(&self, step: &KickoffEventStepStarted) {
        let mut squares = squares_where(&self.show.seen(), |player| player.team == step.team);
        squares.extend(step.landing_square);
        self.scene.camera.release();
        self.scene.camera.fit_squares(&squares, FIT_MS);
    }

    fn listen_to_the_opening(self: &Rc<Self>) {
        let show = &self.show;
        let this = Rc::clone(self);
        on!(show, CameraFollow, Event::CameraShowTeam(shown) => {
            this.frame_on_phone(&this.dugout_of(shown.team));
        });
        let this = Rc::clone(self);
        on!(show, CameraFollow, Event::ShowSetupControls(controls) => {
            if this.is_phone() {
                this.scene.camera.forget_coach_zoom();
                let points = this.setup_points(controls.active_team.id);
                this.scene.camera.fit_points(&points, OPENING_MOVE_MS);
            }
        });
        let this = Rc::clone(self);
        on!(show, CameraFollow, Event::PhaseChanged(changed) => {
            if changed.phase == Phase::Setup && !this.is_phone() {
                this.scene.camera.reset(MOVE_MS);
            }
        });
        let this = Rc::clone(self);
        on!(show, CameraFollow, Event::KickoffStarted => {
            let squares = squares_where(&this.show.seen(), |_| true);
            let points: Vec<Point> = squares.into_iter().map(grid_to_pixel).collect();
            this.frame_on_phone(&points);
        });
    }

    fn frame_on_phone(&self, points: &[Point]) {
        if self.is_phone() {
            self.scene.camera.release();
            self.scene.camera.fit_points(points, OPENING_MOVE_MS);
        }
    }

    fn dugout_of(&self, team: TeamId) -> Vec<Point> {
        let dugouts = &self.scene.grounds.dugouts;
        dugouts.get(team.place()).cloned().unwrap_or_default()
    }

    fn setup_points(&self, team: TeamId) -> Vec<Point> {
        let game = self.show.seen();
        let Some(frame) = game.format.layout.frames.get(team.place()) else {
            return self.dugout_of(team);
        };
        let along = Span {
            min: 0,
            max: frame.arm.scrimmage,
        };
        let (min, max) = frame.block_of(along, frame.arm.setup_across);
        let corners = [
            min,
            Square::new(max.x, min.y),
            Square::new(min.x, max.y),
            max,
        ];
        let corners = corners.into_iter().map(grid_to_pixel);
        corners.chain(self.dugout_of(team)).collect()
    }

    fn listen_to_blocks(self: &Rc<Self>) {
        let show = &self.show;
        let this = Rc::clone(self);
        on!(show, CameraFollow, Event::BlockDialog(block) => {
            this.frame_pair([block.attacker, block.defender]);
        });
        let this = Rc::clone(self);
        on!(show, CameraFollow, Event::BlockDiceRolled(block) => {
            this.frame_pair([block.attacker, block.defender]);
        });
    }

    fn frame_pair(&self, pair: [PlayerId; 2]) {
        let squares = squares_of(&self.show.seen(), &pair);
        if self.is_phone() {
            self.scene.camera.release();
            self.scene.camera.focus_squares(&squares, MOVE_MS);
        } else {
            self.scene.camera.keep_in_view(&with_push_square(squares));
        }
    }

    fn listen_to_turns(self: &Rc<Self>) {
        let show = &self.show;
        let this = Rc::clone(self);
        on!(show, CameraFollow, Event::GameStateRestored(_) => {
            this.was_restored.set(true);
            this.next_choice.take();
            this.previous_team.set(this.show.seen().active_team);
            this.is_choosing_interceptor.set(false);
            this.scene.camera.reset(MOVE_MS);
        });
        let this = Rc::clone(self);
        on!(show, CameraFollow, Event::TurnStarted(turn) => this.show_turn(turn.team));
    }

    fn show_turn(&self, team: TeamId) {
        self.next_choice.take();
        self.is_choosing_interceptor.set(false);
        let camera = &self.scene.camera;
        camera.release();
        let before = self.previous_team.replace(Some(team));
        if self.was_restored.replace(false) {
            return camera.overview(MOVE_MS);
        }
        let game = self.show.seen();
        let next = squares_where(&game, |player| player.team == team);
        if before.is_some_and(|before| before != team) {
            camera.handoff(&squares_where(&game, |_| true), &next);
        } else if next.is_empty() {
            camera.overview(MOVE_MS);
        } else {
            camera.fit_squares(&next, TEAM_MS);
        }
    }

    fn listen_to_choices(self: &Rc<Self>) {
        let show = &self.show;
        let this = Rc::clone(self);
        on!(show, CameraFollow, Event::UpdateActionSteps(steps) => {
            this.show_aim(&steps.current_step);
        });
        let this = Rc::clone(self);
        on!(show, CameraFollow, Event::CameraChooseNextPlayer(choice) => {
            if !this.is_choosing_interceptor.get() {
                this.scene.camera.release();
                this.next_choice.replace(Some(choice.clone()));
                this.frame_next_choice();
            }
        });
        let this = Rc::clone(self);
        on!(show, CameraFollow, Event::ActionResolved(resolved) => {
            let awaited = this.next_choice.borrow().as_ref().map(|choice| choice.player);
            if awaited == Some(resolved.player) {
                this.frame_next_choice();
            }
        });
        let this = Rc::clone(self);
        on!(show, CameraFollow, Event::NetworkCommandRejected(_) => {
            this.next_choice.take();
        });
    }

    fn show_aim(&self, step: &str) {
        let aim = self.throw_aim(step);
        let aiming = aim.as_ref().map(|_| String::from(step));
        if self.aiming_step.replace(aiming.clone()) == aiming {
            return;
        }
        if let Some(aim) = aim {
            self.scene.camera.focus_squares(&aim, MOVE_MS);
        }
    }

    fn throw_aim(&self, step: &str) -> Option<Vec<Square>> {
        let (game, plan) = (self.show.seen(), &self.scene.interaction);
        let throws_mate = step == THROW_STEP && plan.mode() == Some(Action::ThrowTeamMate);
        let id = plan
            .selected_player()
            .filter(|_| step == PASS_STEP || throws_mate)?;
        let stands_at = || game.find(id).and_then(|player| player.at);
        let from = plan.last_waypoint().or_else(stands_at)?;
        let is_in_range = |to: &Square| range_value(from, *to).is_some();
        let receivers = || {
            game.teammates_of(id)
                .filter(|mate| mate.is(Status::Active))
                .filter_map(|mate| mate.at.filter(is_in_range))
        };
        let aims: Vec<Square> = if throws_mate {
            short_throw_aims(&game.format, from).collect()
        } else {
            receivers().collect()
        };
        Some([from].into_iter().chain(aims).collect())
    }

    fn frame_next_choice(&self) {
        let choice = self.next_choice.borrow().clone();
        let Some(choice) = choice else {
            return;
        };
        let game = self.show.seen();
        if game.active_team != Some(choice.team) || !is_turn_running(&game) {
            self.next_choice.take();
            return;
        }
        if game.active.is_some() || !game.turn.activated.contains(&choice.player) {
            return;
        }
        self.next_choice.take();
        let squares = squares_where(&game, |player| {
            player.team == choice.team && can_act(&game, player)
        });
        self.scene.camera.fit_squares(&squares, FIT_MS);
    }
}
