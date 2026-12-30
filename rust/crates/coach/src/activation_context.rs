use alloc::{rc::Rc, vec::Vec};
use core::cell::RefCell;

use domain::{
    ids::{PlayerId, TeamId},
    rules::raise_dead::has_roster_rule,
    skills::reroll_arbiter::team_reroll_available,
    square::Square,
    state::{player::Player, words::Status},
};

use crate::{
    activation::Tier,
    available::Available,
    board::{BallView, Board, FieldPlayer, distance, first_ball, standing, to_goal},
    board_memo::Drawer,
    late_reach::can_still_score,
    player_worth::{Valuer, clock_factor},
    routes::{Route, Routes, Terms, fall_risk, routes_for, with_team_reroll},
    threat_targets::{Removal, removal_of},
    weights::Weights,
};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Goal {
    Attack,
    Finish,
    Protect,
}

type Known<T> = RefCell<Vec<(PlayerId, T)>>;

struct Book<'a> {
    board: Rc<Board<'a>>,
    w: Rc<Weights>,
    plain: Known<Rc<Routes>>,
    rerolled: Known<Rc<Routes>>,
    removals: Known<Removal>,
}

fn known_or<T: Clone>(known: &Known<T>, player: PlayerId, make: impl FnOnce() -> T) -> T {
    let found = known
        .borrow()
        .iter()
        .find(|(held, _)| *held == player)
        .map(|(_, value)| value.clone());
    found.unwrap_or_else(|| {
        let value = make();
        known.borrow_mut().push((player, value.clone()));
        value
    })
}

impl Book<'_> {
    fn plain(&self, player: &FieldPlayer) -> Rc<Routes> {
        known_or(&self.plain, player.id, || {
            Rc::new(routes_for(&self.board, player, Terms::default()))
        })
    }

    fn rerolled(&self, player: &FieldPlayer) -> Rc<Routes> {
        known_or(&self.rerolled, player.id, || {
            Rc::new(with_team_reroll(&self.board, &self.plain(player), player))
        })
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Rerolling {
    Skills,
    Team,
}

#[derive(Clone)]
pub struct RouteView<'a> {
    book: Rc<Book<'a>>,
    rerolling: Rerolling,
    own: Vec<(PlayerId, Rc<Routes>)>,
}

impl<'a> RouteView<'a> {
    fn of(book: &Rc<Book<'a>>, rerolling: Rerolling) -> Self {
        Self {
            book: Rc::clone(book),
            rerolling,
            own: Vec::new(),
        }
    }

    #[must_use]
    pub fn with(&self, player: PlayerId, routes: Rc<Routes>) -> Self {
        let mut view = self.clone();
        view.own.retain(|(held, _)| *held != player);
        view.own.push((player, routes));
        view
    }

    #[must_use]
    pub fn of_player(&self, player: &FieldPlayer) -> Rc<Routes> {
        let own = self.own.iter().find(|(held, _)| *held == player.id);
        match (own, self.rerolling) {
            (Some((_, routes)), _) => Rc::clone(routes),
            (None, Rerolling::Skills) => self.book.plain(player),
            (None, Rerolling::Team) => self.book.rerolled(player),
        }
    }
}

pub struct Context<'a> {
    pub goal: Goal,
    pub skill_plans: bool,
    pub board: Rc<Board<'a>>,
    pub w: Rc<Weights>,
    pub available: Available<'a>,
    pub team_reroll: bool,
    pub spare_reroll: bool,
    pub turn_left: f64,
    pub turnover: f64,
    pub urgency: f64,
    pub casualty: f64,
    pub route_view: RouteView<'a>,
    pub plain_view: RouteView<'a>,
    pub move_view: RouteView<'a>,
    pub memo: Rc<Drawer>,
    pub root_memo: Option<Rc<Drawer>>,
}

impl Clone for Context<'_> {
    fn clone(&self) -> Self {
        Self {
            board: Rc::clone(&self.board),
            w: Rc::clone(&self.w),
            available: self.available.clone(),
            route_view: self.route_view.clone(),
            plain_view: self.plain_view.clone(),
            move_view: self.move_view.clone(),
            memo: Rc::default(),
            root_memo: None,
            ..*self
        }
    }
}

impl<'a> Context<'a> {
    #[must_use]
    pub fn routes(&self, player: &FieldPlayer) -> Rc<Routes> {
        self.route_view.of_player(player)
    }

    #[must_use]
    pub fn plain_routes(&self, player: &FieldPlayer) -> Rc<Routes> {
        self.plain_view.of_player(player)
    }

    #[must_use]
    pub fn move_routes(&self, player: &FieldPlayer) -> Rc<Routes> {
        self.move_view.of_player(player)
    }

    #[must_use]
    pub fn removal(&self, target: &FieldPlayer) -> Removal {
        let book = &self.plain_view.book;
        known_or(&book.removals, target.id, || {
            removal_of(&book.board, &book.w, target)
        })
    }

    #[must_use]
    pub fn shared_memo(&self) -> &Drawer {
        self.root_memo.as_ref().unwrap_or(&self.memo)
    }

    #[must_use]
    pub fn valuer(&self) -> Valuer<'_, 'a> {
        Valuer {
            board: &self.board,
            w: &self.w,
        }
    }
}

pub struct ContextArgs<'a> {
    pub board: Rc<Board<'a>>,
    pub w: Rc<Weights>,
    pub available: Available<'a>,
    pub skill_plans: bool,
}

fn urgency_of(board: &Board) -> f64 {
    let distance = first_ball(board)
        .at()
        .map(|at| f64::from(to_goal(board, at)));
    let pace = distance.map_or(0.0, |distance| distance / f64::from(board.turns_left + 1));
    let all: i32 = board
        .ours()
        .iter()
        .map(|player| i32::from(player.stats.ma))
        .sum();
    let count = u32::try_from(board.ours().len()).unwrap_or(1).max(1);
    let speed = f64::from(all) / f64::from(count);
    ((pace / 4.0).clamp(1.0, 3.0) * 6.0) / speed.max(3.0)
}

#[must_use]
pub fn context(args: ContextArgs<'_>) -> Context<'_> {
    let ContextArgs {
        board,
        w,
        available,
        skill_plans,
    } = args;
    let team_reroll = team_reroll_available(board.game, board.us);
    let spare_reroll = team_reroll && board.rerolls > board.turns_left;
    let book = Rc::new(Book {
        board: Rc::clone(&board),
        w: Rc::clone(&w),
        plain: RefCell::default(),
        rerolled: RefCell::default(),
        removals: RefCell::default(),
    });
    let view = |can_reroll: &bool| {
        RouteView::of(
            &book,
            if *can_reroll {
                Rerolling::Team
            } else {
                Rerolling::Skills
            },
        )
    };
    Context {
        goal: phase_goal(&board, &available),
        skill_plans,
        team_reroll,
        spare_reroll,
        urgency: urgency_of(&board),
        casualty: w.casualty_hit * casualty_worth(&board) * clock_factor(&board, w.hit_clock),
        turn_left: 0.0,
        turnover: exposure(&board, &w, None),
        route_view: view(&team_reroll),
        plain_view: view(&false),
        move_view: view(&spare_reroll),
        memo: Rc::default(),
        root_memo: None,
        board,
        w,
        available,
    }
}

#[must_use]
pub fn for_activation<'a>(c: &Context<'a>, player: &FieldPlayer, turn_left: f64) -> Context<'a> {
    Context {
        turn_left,
        turnover: exposure(&c.board, &c.w, Some(player)) + turn_left,
        root_memo: Some(Rc::clone(c.root_memo.as_ref().unwrap_or(&c.memo))),
        ..c.clone()
    }
}

fn exposure(board: &Board, w: &Weights, faller: Option<&FieldPlayer>) -> f64 {
    let turns = f64::from(board.turns_left + 1);
    let does_mark = if faller.is_some_and(|faller| marks_their_carrier(board, faller)) {
        1.0
    } else {
        0.0
    };
    w.turnover_base
        + w.turnover_rerolls * (1.0 - f64::from(board.rerolls) / turns).max(0.0)
        + w.turnover_carrier * carrier_exposure(board, faller)
        + w.turnover_marker * does_mark
        + w.turnover_behind * (-board.lead).max(0.0) * (1.0 - game_left(board))
}

fn marks_their_carrier(board: &Board, faller: &FieldPlayer) -> bool {
    match first_ball(board) {
        BallView::Carried { carrier, at, .. } => {
            carrier.team != board.us && standing(faller) && distance(faller.at, *at) == 1
        }
        BallView::Loose { .. } | BallView::None { .. } => false,
    }
}

fn corners_of(board: &Board, at: Square, left_out: [Option<PlayerId>; 2]) -> i32 {
    let is_corner = |mate: &&FieldPlayer| {
        !left_out.contains(&Some(mate.id))
            && standing(mate)
            && mate.at.x.abs_diff(at.x) == 1
            && mate.at.y.abs_diff(at.y) == 1
    };
    board.ours().iter().filter(is_corner).map(|_| 1).sum()
}

fn carrier_exposure(board: &Board, faller: Option<&FieldPlayer>) -> f64 {
    let BallView::Carried { carrier, at, .. } = first_ball(board) else {
        return 0.0;
    };
    let faller = faller.map(|faller| faller.id);
    if carrier.team != board.us || faller == Some(carrier.id) || board.opponent_turns_left == 0 {
        return 0.0;
    }
    if threats(board, *at) == 0 {
        return 0.0;
    }
    if board.marks_at(*at) > 0 {
        return 1.0;
    }
    let corners = corners_of(board, *at, [Some(carrier.id), faller]);
    if corners >= 3 {
        0.0
    } else {
        1.0 - f64::from(corners) / 4.0
    }
}

fn game_left(board: &Board) -> f64 {
    f64::from(board.turns_left + if board.half2 { 0 } else { 6 }) / 11.0
}

struct SppValues {
    casualty: f64,
    touchdown: f64,
}

const SPP_VALUES: SppValues = SppValues {
    casualty: 2.0,
    touchdown: 3.0,
};
const BRAWLIN_BRUTES: SppValues = SppValues {
    casualty: 3.0,
    touchdown: 2.0,
};

fn spp_values_for(board: &Board, team: TeamId) -> SppValues {
    let team = board.game.find_team(team);
    let is_brutal = team.is_some_and(|team| has_roster_rule(board.game, team, "Brawlin' Brutes"));
    if is_brutal {
        BRAWLIN_BRUTES
    } else {
        SPP_VALUES
    }
}

fn casualty_worth(board: &Board) -> f64 {
    let values = spp_values_for(board, board.us);
    (values.casualty / values.touchdown) * (SPP_VALUES.touchdown / SPP_VALUES.casualty)
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Bet {
    pub chance: f64,
    pub falls: f64,
}

impl From<f64> for Bet {
    fn from(chance: f64) -> Self {
        Self {
            chance,
            falls: 1.0 - chance,
        }
    }
}

impl From<&Route> for Bet {
    fn from(route: &Route) -> Self {
        Self {
            chance: route.chance(),
            falls: fall_risk(route),
        }
    }
}

#[must_use]
pub fn gamble(c: &Context, bet: impl Into<Bet>, gain: f64) -> f64 {
    let Bet { chance, falls } = bet.into();
    chance * gain - falls * (c.turnover + c.w.own_down)
}

#[must_use]
pub fn tier_for(chance: f64, threshold: f64, safe: Tier) -> Tier {
    if chance >= threshold {
        safe
    } else {
        Tier::Risky
    }
}

fn count_theirs(board: &Board, does_count: impl Fn(&FieldPlayer) -> bool) -> i32 {
    board
        .theirs()
        .iter()
        .map(|opponent| i32::from(does_count(opponent)))
        .sum()
}

fn can_reach(opponent: &Player, squares: i32) -> bool {
    squares <= i32::from(opponent.stats.ma) + 3
}

#[must_use]
pub fn threats(board: &Board, at: Square) -> i32 {
    count_theirs(board, |opponent| {
        !opponent.is(Status::Stunned) && can_reach(opponent, distance(opponent.at, at))
    })
}

#[must_use]
pub fn crowd(board: &Board, at: Square) -> i32 {
    count_theirs(board, |opponent| {
        standing(opponent) && distance(opponent.at, at) <= 3
    })
}

#[must_use]
pub fn score_chance_of(c: &Context, player: &FieldPlayer) -> f64 {
    let routes = c.routes(player);
    let scoring = routes
        .iter()
        .filter(|route| to_goal(&c.board, route.to) == 0);
    scoring.fold(0.0, |best, route| route.chance().max(best))
}

#[must_use]
pub fn best_reach(c: &Context, player: &FieldPlayer) -> f64 {
    let here = to_goal(&c.board, player.at);
    let square = c.w.advance * c.urgency;
    if square <= 0.0 {
        return f64::from(here);
    }
    let routes = c.move_routes(player);
    let best = routes.iter().fold(0.0, |best: f64, route| {
        let gained = f64::from(here - to_goal(&c.board, route.to)) * square;
        best.max(gamble(c, route, gained))
    });
    f64::from(here) - best / square
}

fn phase_goal(board: &Board, available: &Available) -> Goal {
    if board.turns_left > 1 {
        return Goal::Attack;
    }
    if can_still_score(board, available) {
        Goal::Finish
    } else {
        Goal::Protect
    }
}
