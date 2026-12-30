use alloc::{rc::Rc, vec::Vec};
use core::cmp::Ordering;

use domain::{
    ids::PlayerId,
    rules::{
        pass_range::{PassRange, PassType, range_value},
        throw_teammate::{is_right_stuff_eligible, team_mate_modes},
    },
    skill::Skill,
    square::Square,
    state::{player::Player, words::Action},
};

use crate::{
    activation::Role,
    activation_context::{Context, Goal, crowd, gamble},
    board::{
        BallView, Board, FieldPlayer, Offset, across_gap, can_carry, carrier_of, carries_for,
        distance, first_ball, forward_of, frame_of, neighbours, on_pitch, pitch_height,
        pitch_width, standing, step_from, to_goal,
    },
    board_memo::Family,
    chance::{CERTAIN, IMPOSSIBLE, pass_roll, roll_chance},
    late_reach::{next_turn_reach, opponent_can_score},
    order::by_id,
    pass_range::pass_range,
    teammate_activations::{throw_reach, throwable, throwers_for},
    throw_spots::{Aimed, pass_odds},
};

const CORNERS: [(i32, i32); 4] = [(-1, -1), (-1, 1), (1, -1), (1, 1)];
const RECEIVER_LANES: [i32; 3] = [-2, 0, 2];
const SCREEN_LANES: [i32; 5] = [-4, -2, 0, 2, 4];
const WIDE_ENOUGH: i32 = 3;

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct RoleSquare {
    pub role: Role,
    pub at: Square,
    pub value: f64,
    pub only: Option<PlayerId>,
}

struct Sheet<'b, 'a> {
    c: &'b Context<'a>,
    squares: Vec<RoleSquare>,
}

impl Sheet<'_, '_> {
    fn add(&mut self, square: RoleSquare) {
        if square.value > 0.0 && on_pitch(&self.c.board.game.format, square.at) {
            self.squares.push(square);
        }
    }

    fn add_all(&mut self, squares: impl Iterator<Item = Square>, like: RoleSquare) {
        for at in squares {
            self.add(RoleSquare { at, ..like });
        }
    }
}

const fn at_large(role: Role, value: f64) -> RoleSquare {
    RoleSquare {
        role,
        at: Square::new(0, 0),
        value,
        only: None,
    }
}

fn offset(at: Square, (x, y): (i32, i32)) -> Square {
    Square::of(at.column() + x, at.row() + y)
}

fn launch_squares(sheet: &mut Sheet, carrier: &FieldPlayer) {
    let Context { board, w, .. } = sheet.c;
    let is_near = || to_goal(board, carrier.at) <= throw_reach(carrier) + next_turn_reach(carrier);
    if board.turns_left != 1 || !is_right_stuff_eligible(carrier) || !is_near() {
        return;
    }
    for thrower in throwers_for(board, carrier) {
        let like = RoleSquare {
            only: Some(thrower.id),
            ..at_large(Role::Throw, w.launch)
        };
        sheet.add_all(neighbours(&board.game.format, carrier.at), like);
    }
}

fn first_by<'b>(
    players: impl Iterator<Item = &'b FieldPlayer>,
    order: impl Fn(&FieldPlayer, &FieldPlayer) -> Ordering,
) -> Option<&'b FieldPlayer> {
    players.min_by(|a, b| order(a, b).then_with(|| by_id(a, b)))
}

fn flank_runner<'b>(board: &'b Board, carrier: &FieldPlayer) -> Option<&'b FieldPlayer> {
    let is_wide = |player: &FieldPlayer| across_gap(board, player.at, carrier.at) >= WIDE_ENOUGH;
    let runners = board
        .ours()
        .iter()
        .filter(|mate| mate.id != carrier.id && standing(mate) && can_carry(mate));
    first_by(runners, |a, b| {
        b.stats
            .ma
            .cmp(&a.stats.ma)
            .then_with(|| is_wide(b).cmp(&is_wide(a)))
    })
}

fn flank_pays(board: &Board, (carrier, runner): (&FieldPlayer, &FieldPlayer), at: Square) -> bool {
    let is_short = matches!(
        range_value(carrier.at, at),
        Some(PassType::QuickPass | PassType::ShortPass)
    );
    let is_reached = (carrier.stats.pa > 0 && is_short)
        || distance(carrier.at, at) <= i32::from(carrier.stats.ma);
    is_reached && to_goal(board, at) <= next_turn_reach(runner)
}

fn flank_squares(sheet: &mut Sheet, carrier: &FieldPlayer) {
    let Context { board, w, .. } = sheet.c;
    if w.flank == 0.0 {
        return;
    }
    let pressed = crowd(board, carrier.at);
    let Some(runner) = flank_runner(board, carrier).filter(|_| pressed > 0) else {
        return;
    };
    let format = &board.game.format;
    let across = (1..pitch_height(format) - 1)
        .map(|y| y - carrier.at.row())
        .filter(|gap| gap.abs() >= WIDE_ENOUGH);
    let lanes =
        (0..=3).flat_map(|along| across.clone().map(move |across| Offset { along, across }));
    for at in lanes.map(|by| forward_of(board, carrier.at, by)) {
        if on_pitch(format, at) && flank_pays(board, (carrier, runner), at) {
            let value = w.flank * f64::from(pressed - crowd(board, at));
            sheet.add(RoleSquare {
                role: Role::Flank,
                at,
                value,
                only: Some(runner.id),
            });
        }
    }
}

struct Deep<'b, 'a> {
    c: &'b Context<'a>,
    carrier: &'b FieldPlayer,
}

impl<'b> Deep<'b, '_> {
    fn range(&self, at: Square, receiver: &FieldPlayer) -> Option<PassRange> {
        let board = &self.c.board;
        let format = &board.game.format;
        let run = to_goal(board, at);
        if at.row() <= 0
            || at.row() >= pitch_height(format) - 1
            || run <= 0
            || run > i32::from(receiver.stats.ma)
        {
            return None;
        }
        pass_range(format, self.carrier.at, at).filter(|range| range.kind != PassType::LongBomb)
    }

    fn is_deep(&self, player: &FieldPlayer) -> bool {
        self.range(player.at, player).is_some()
    }

    fn can_go(&self, player: &FieldPlayer) -> bool {
        self.is_deep(player)
            || self.c.move_routes(player).iter().any(|route| {
                self.range(route.to, player).is_some() && gamble(self.c, route, self.c.w.deep) > 0.0
            })
    }

    fn can_move(&self, player: &FieldPlayer) -> bool {
        self.c.available.allows(player.id, Action::Move)
    }

    fn mates(&self) -> impl Iterator<Item = &'b FieldPlayer> {
        let carrier = self.carrier.id;
        self.c
            .board
            .ours()
            .iter()
            .filter(move |mate| mate.id != carrier && standing(mate))
    }

    fn receiver(&self) -> Option<&'b FieldPlayer> {
        let hands =
            |player: &Player| i32::from(player.stats.ag) - i32::from(player.has(Skill::Catch));
        let mut mates: Vec<&FieldPlayer> = self
            .mates()
            .filter(|mate| can_carry(mate) && self.can_move(mate))
            .collect();
        mates.sort_by(|a, b| {
            hands(a)
                .cmp(&hands(b))
                .then_with(|| b.stats.ma.cmp(&a.stats.ma))
                .then_with(|| by_id(a, b))
        });
        mates.into_iter().find(|mate| self.can_go(mate))
    }

    fn square(&self, at: Square, receiver: &FieldPlayer) -> Option<RoleSquare> {
        let Self { c, carrier } = self;
        let range = self.range(at, receiver)?;
        let odds = pass_odds(
            c,
            &Aimed {
                thrower: carrier,
                mate: receiver,
                aim: at,
                range,
                opponents: &[],
            },
        );
        let works = if carrier.has(Skill::Pass) {
            CERTAIN
        } else {
            IMPOSSIBLE
        };
        let throws = roll_chance(&pass_roll(carrier, odds.target, odds.strays), works);
        let value = c.w.deep * throws - c.w.deep_crowd * f64::from(crowd(&c.board, at));
        Some(RoleSquare {
            role: Role::Deep,
            at,
            value,
            only: Some(receiver.id),
        })
    }
}

fn deep_squares(sheet: &mut Sheet, carrier: &FieldPlayer) {
    let c = sheet.c;
    let deep = Deep { c, carrier };
    if carrier.stats.pa <= 0 || to_goal(&c.board, carrier.at) <= next_turn_reach(carrier) {
        return;
    }
    if deep
        .mates()
        .any(|mate| !deep.can_move(mate) && deep.is_deep(mate))
    {
        return;
    }
    let Some(receiver) = deep.receiver() else {
        return;
    };
    let format = &c.board.game.format;
    let columns = 0..pitch_width(format);
    let squares =
        columns.flat_map(|x| (1..pitch_height(format) - 1).map(move |y| Square::of(x, y)));
    for square in squares
        .filter(|at| on_pitch(format, *at))
        .filter_map(|at| deep.square(at, receiver))
    {
        sheet.add(square);
    }
}

fn transfer_squares(c: &Context, carrier: &FieldPlayer) -> Vec<RoleSquare> {
    let mut sheet = Sheet {
        c,
        squares: Vec::new(),
    };
    launch_squares(&mut sheet, carrier);
    flank_squares(&mut sheet, carrier);
    deep_squares(&mut sheet, carrier);
    sheet.squares
}

fn corner_worth(c: &Context, carrier: &FieldPlayer, transfer: &[RoleSquare]) -> f64 {
    let has_acted = |player: PlayerId| c.board.game.turn.activated.contains(&player);
    let is_planned = || {
        transfer
            .iter()
            .any(|square| square.only.is_none_or(|only| !has_acted(only)))
    };
    c.w.cage_corner
        + if has_acted(carrier.id) && !is_planned() {
            c.w.cage_keep
        } else {
            0.0
        }
}

fn own_carrier_squares(sheet: &mut Sheet, carrier: &FieldPlayer) {
    let c = sheet.c;
    let at = carrier.at;
    let has_turns = c.board.turns_left != 0;
    let transfer = if has_turns {
        transfer_squares(c, carrier)
    } else {
        Vec::new()
    };
    let corner = corner_worth(c, carrier, &transfer);
    sheet.add_all(
        CORNERS.into_iter().map(|by| offset(at, by)),
        at_large(Role::Cage, corner),
    );
    if !has_turns {
        return;
    }
    let lanes = (2..=4).flat_map(|along| RECEIVER_LANES.map(|across| Offset { along, across }));
    let ahead = lanes.map(|by| forward_of(&c.board, at, by));
    sheet.add_all(ahead, at_large(Role::Receiver, c.w.receiver));
    sheet.squares.extend(transfer);
}

fn cage_wall_squares(sheet: &mut Sheet, at: Square, press: f64) {
    let board = &sheet.c.board;
    for wall in board
        .theirs()
        .iter()
        .filter(|wall| wall.at.is_beside(at) && standing(wall))
    {
        let outside =
            neighbours(&board.game.format, wall.at).filter(|near| distance(*near, at) > 1);
        sheet.add_all(outside, at_large(Role::Mark, press / 2.0));
    }
}

fn mark_squares(sheet: &mut Sheet, at: Square) {
    let Context { board, w, .. } = sheet.c;
    let markers: i32 = board
        .ours()
        .iter()
        .filter(|mate| mate.at.is_beside(at) && standing(mate))
        .map(|_| 1)
        .sum();
    let press = w.mark_carrier / f64::from(1 + markers);
    if press <= 0.0 {
        return;
    }
    for near in neighbours(&board.game.format, at) {
        let assist = if board.marks_at(near) == 1 {
            w.assist
        } else {
            0.0
        };
        sheet.add(RoleSquare {
            at: near,
            ..at_large(Role::Mark, press + assist)
        });
    }
    cage_wall_squares(sheet, at, press);
}

fn their_carrier_squares(sheet: &mut Sheet, carrier: &FieldPlayer) {
    let Context { board, w, goal, .. } = sheet.c;
    let is_preserving =
        *goal == Goal::Protect && carries_for(board, board.us) && !opponent_can_score(board);
    if !is_preserving {
        mark_squares(sheet, carrier.at);
    }
    let frame = frame_of(board, carrier.team);
    for along in [2, 4] {
        let lanes =
            SCREEN_LANES.map(|across| step_from(frame, carrier.at, Offset { along, across }));
        sheet.add_all(
            lanes.into_iter(),
            at_large(Role::Screen, w.screen - f64::from(along) * 0.5),
        );
    }
}

struct RoleSquares;

impl Family for RoleSquares {
    type Key = u64;
    type Value = Rc<[RoleSquare]>;
}

#[must_use]
pub fn role_squares(c: &Context) -> Rc<[RoleSquare]> {
    c.shared_memo()
        .get_or::<RoleSquares>(c.turnover.to_bits(), || squares_for(c).into())
}

fn squares_for(c: &Context) -> Vec<RoleSquare> {
    let mut sheet = Sheet {
        c,
        squares: Vec::new(),
    };
    match first_ball(&c.board) {
        BallView::Carried { carrier, .. } if carrier.team == c.board.us => {
            own_carrier_squares(&mut sheet, carrier);
        }
        BallView::Carried { carrier, .. } => their_carrier_squares(&mut sheet, carrier),
        BallView::Loose { at, .. } => {
            sheet.add_all(
                neighbours(&c.board.game.format, *at),
                at_large(Role::Chase, c.w.chase),
            );
        }
        BallView::None { .. } => {}
    }
    park_squares(&mut sheet);
    sheet.squares
}

fn park_kind(mate: &Player) -> f64 {
    if mate.has(Skill::Swoop) {
        return 1.0;
    }
    if mate.has(Skill::LethalFlight) {
        0.6
    } else {
        0.3
    }
}

fn steadies(thrower: &Player, mate: &Player) -> f64 {
    if thrower.has(Skill::ReallyStupid) && !mate.has(Skill::ReallyStupid) {
        0.5
    } else {
        0.0
    }
}

fn parked_mate<'b>(board: &'b Board, thrower: &FieldPlayer) -> Option<&'b FieldPlayer> {
    let carrier = carrier_of(board).map(|carrier| carrier.id);
    let gap = |mate: &FieldPlayer| distance(mate.at, thrower.at);
    let mates = board
        .ours()
        .iter()
        .filter(|mate| Some(mate.id) != carrier && throwable(thrower, mate));
    first_by(mates, |a, b| {
        park_kind(b)
            .total_cmp(&park_kind(a))
            .then_with(|| gap(a).cmp(&gap(b)))
    })
}

fn stay_beside(sheet: &mut Sheet, thrower: &FieldPlayer) {
    let Context {
        board,
        w,
        available,
        ..
    } = sheet.c;
    for mate in board
        .ours()
        .iter()
        .filter(|mate| !available.has(mate.id) && throwable(thrower, mate))
    {
        let value = w.park * (park_kind(mate) + steadies(thrower, mate));
        let like = RoleSquare {
            only: Some(thrower.id),
            ..at_large(Role::Park, value)
        };
        sheet.add_all(neighbours(&board.game.format, mate.at), like);
    }
}

fn park_beside(sheet: &mut Sheet, thrower: &FieldPlayer) {
    let Context { board, w, .. } = sheet.c;
    let Some(mate) = parked_mate(board, thrower) else {
        return;
    };
    let value = w.park * (park_kind(mate) + steadies(thrower, mate));
    let like = RoleSquare {
        only: Some(mate.id),
        ..at_large(Role::Park, value)
    };
    if thrower.has(Skill::ReallyStupid) {
        sheet.add_all(neighbours(&board.game.format, thrower.at), like);
        return;
    }
    let reach = i32::from(thrower.stats.ma);
    let around = (-reach..=reach)
        .flat_map(|x| (-reach..=reach).map(move |y| (x, y)))
        .filter(|by| *by != (0, 0));
    sheet.add_all(around.map(|by| offset(thrower.at, by)), like);
}

fn park_squares(sheet: &mut Sheet) {
    let Context {
        board, available, ..
    } = sheet.c;
    if board.turns_left == 0 {
        return;
    }
    let throwers = board
        .ours()
        .iter()
        .filter(|mate| standing(mate) && team_mate_modes(mate).next().is_some());
    for thrower in throwers {
        let is_stupid = thrower.has(Skill::ReallyStupid);
        if is_stupid {
            stay_beside(sheet, thrower);
        }
        if is_stupid || !available.has(thrower.id) {
            park_beside(sheet, thrower);
        }
    }
}
