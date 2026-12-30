use alloc::{rc::Rc, vec::Vec};
use core::cell::OnceCell;

use domain::{
    game::Match,
    ids::{PlayerId, TeamId},
    managers::turn_manager::get_turn_number,
    rules::{
        injury_rules::carries_injuries, pitch_squares::is_standable_square,
        team_rerolls::team_rerolls_left,
    },
    skill::Skill,
    square::Square,
    state::{
        player::Player,
        turn::{BallId, BallSlot},
        words::{Action, Status, Weather},
    },
    table::Table,
    variants::{Arm, Format, Frame, Heading, Span},
};

pub use crate::field_player::FieldPlayer;
use crate::{
    board_memo::Drawer,
    cells::{Cells, Key, Rows, key},
    desk::{Desk, Ground},
    helpers::Helpers,
    zones::{Marks, Zones, marks_of},
};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Seat {
    pub team: TeamId,
    pub frame: Frame,
}

#[derive(Clone)]
pub enum BallView {
    Carried {
        id: BallId,
        at: Square,
        carrier: FieldPlayer,
    },
    Loose {
        id: BallId,
        at: Square,
    },
    None {
        id: BallId,
    },
}

impl BallView {
    #[must_use]
    pub const fn id(&self) -> BallId {
        match self {
            Self::Carried { id, .. } | Self::Loose { id, .. } | Self::None { id } => *id,
        }
    }

    #[must_use]
    pub const fn at(&self) -> Option<Square> {
        match self {
            Self::Carried { at, .. } | Self::Loose { at, .. } => Some(*at),
            Self::None { .. } => None,
        }
    }

    #[must_use]
    pub const fn carrier(&self) -> Option<&FieldPlayer> {
        match self {
            Self::Carried { carrier, .. } => Some(carrier),
            Self::Loose { .. } | Self::None { .. } => None,
        }
    }

    #[must_use]
    pub const fn loose_at(&self) -> Option<Square> {
        match self {
            Self::Loose { at, .. } => Some(*at),
            Self::Carried { .. } | Self::None { .. } => None,
        }
    }
}

#[derive(Clone)]
pub struct Balls {
    pub first: BallView,
    pub second: Option<BallView>,
}

impl Balls {
    pub fn iter(&self) -> impl Iterator<Item = &BallView> {
        core::iter::once(&self.first).chain(&self.second)
    }

    #[must_use]
    pub const fn is_single(&self) -> bool {
        self.second.is_none()
    }
}

#[derive(Clone)]
pub struct Board<'a> {
    pub game: &'a Match,
    pub desk: Rc<Desk>,
    pub ground: Rc<Ground>,
    pub us: TeamId,
    pub seat: Seat,
    pub rivals: Rc<[Seat]>,
    pub balls: Balls,
    pub weather: Weather,
    pub rerolls: i32,
    pub turns_left: i32,
    pub opponent_turns_left: i32,
    pub half2: bool,
    pub lead: f64,
    pub goal_scale: f64,
    pub memo: Drawer,
    everyone: Rc<[FieldPlayer]>,
    our_count: usize,
    marks: Rc<Marks>,
    occupant: Cells<u8>,
    zones: OnceCell<Rc<Zones>>,
    helpers: OnceCell<Rc<Helpers>>,
}

const FITTED_GOAL_SCALE: f64 = 19.0;
pub const POINTS_PER_TOUCHDOWN: f64 = 10.0;
pub const NOWHERE: Square = Square::new(-2, -2);
const NO_FRAME: Frame = Frame {
    heading: Heading::Right,
    arm: Arm {
        length: 1,
        width: 1,
        offset: 0,
        scrimmage: 0,
        setup_across: Span::new(0, 0),
        centre: Span::new(0, 0),
        wide: [Span::new(0, 0), Span::new(0, 0)],
    },
};

#[must_use]
pub fn pitch_width(format: &Format) -> i32 {
    i32::from(format.layout.cols)
}

#[must_use]
pub fn pitch_height(format: &Format) -> i32 {
    i32::from(format.layout.rows)
}

#[must_use]
pub fn middle_row(format: &Format) -> i32 {
    pitch_height(format) / 2
}

#[must_use]
pub fn on_pitch(format: &Format, at: Square) -> bool {
    is_standable_square(format, at)
}

#[must_use]
pub fn distance(a: Square, b: Square) -> i32 {
    a.distance(b)
}

pub fn neighbours(format: &Format, at: Square) -> impl Iterator<Item = Square> {
    at.around().filter(|&near| on_pitch(format, near))
}

fn slot_of(place: usize) -> u8 {
    u8::try_from(place.wrapping_add(1)).unwrap_or(0)
}

impl Board<'_> {
    #[must_use]
    pub fn everyone(&self) -> &[FieldPlayer] {
        &self.everyone
    }

    #[must_use]
    pub fn ours(&self) -> &[FieldPlayer] {
        self.everyone.get(..self.our_count).unwrap_or_default()
    }

    #[must_use]
    pub fn theirs(&self) -> &[FieldPlayer] {
        self.everyone.get(self.our_count..).unwrap_or_default()
    }

    #[must_use]
    pub fn find(&self, player: PlayerId) -> Option<&FieldPlayer> {
        self.everyone.iter().find(|other| other.id == player)
    }

    #[must_use]
    pub fn place_at(&self, cell: Key) -> Option<usize> {
        usize::from(self.occupant.at(cell)).checked_sub(1)
    }

    #[must_use]
    pub fn occupant(&self, at: Square) -> Option<&FieldPlayer> {
        self.everyone.get(self.place_at(self.ground.cell(at)?)?)
    }

    #[must_use]
    pub fn marks_at(&self, at: Square) -> i32 {
        self.ground
            .cell(at)
            .map_or(0, |cell| i32::from(self.marks.at(cell)))
    }

    #[must_use]
    pub fn serial_of(&self, player: &FieldPlayer) -> u32 {
        self.desk.serial(player.own_serial())
    }

    #[must_use]
    pub fn zones(&self) -> &Rc<Zones> {
        self.zones
            .get_or_init(|| Rc::new(Zones::of(&self.marks, self.theirs())))
    }

    #[must_use]
    pub fn helpers(&self) -> &Helpers {
        self.helpers
            .get_or_init(|| Rc::new(Helpers::of(&self.everyone)))
    }

    #[must_use]
    pub fn free_cells(&self) -> Rows {
        let mut free = self.ground.open;
        for player in self.everyone.iter() {
            if let Some(cell) = self.ground.cell(player.at) {
                free.remove(cell);
            }
        }
        free
    }

    #[must_use]
    pub fn with_balls(&self, balls: Balls) -> Self {
        Self {
            balls,
            ..self.clone()
        }
    }

    #[must_use]
    pub fn with_players(&self, changed: &[FieldPlayer]) -> Self {
        let mut board = self.clone();
        let latest = |held: &FieldPlayer| {
            changed
                .iter()
                .find(|next| next.id == held.id)
                .unwrap_or(held)
                .clone()
        };
        board.everyone = self.everyone.iter().map(latest).collect();
        board.helpers = OnceCell::new();
        if changed.iter().any(|next| next.team != self.us) {
            board.zones = OnceCell::new();
        }
        for held in changed.iter().filter_map(|next| self.find(next.id)) {
            board.seat_at(held.at, 0);
        }
        for next in changed {
            board.seat_at(next.at, self.place_of(next.id).map_or(0, slot_of));
        }
        board
    }

    fn seat_at(&mut self, at: Square, slot: u8) {
        if let Some(cell) = self.ground.cell(at) {
            self.occupant.put(cell, slot);
        }
    }

    #[must_use]
    pub fn with_less_marks_near(&self, at: Square) -> Self {
        let mut marks = (*self.marks).clone();
        for near in self.ground.open.near(key(at)) {
            marks.take_one(near);
        }
        Self {
            marks: Rc::new(marks),
            zones: OnceCell::new(),
            ..self.clone()
        }
    }

    fn place_of(&self, player: PlayerId) -> Option<usize> {
        self.everyone.iter().position(|held| held.id == player)
    }
}

#[must_use]
pub const fn first_ball<'b>(board: &'b Board) -> &'b BallView {
    &board.balls.first
}

#[must_use]
pub fn map_balls(board: &Board, change: impl Fn(&BallView) -> BallView) -> Balls {
    Balls {
        first: change(&board.balls.first),
        second: board.balls.second.as_ref().map(change),
    }
}

#[must_use]
pub fn carries_for(board: &Board, team: TeamId) -> bool {
    board
        .game
        .find_team(team)
        .is_some_and(|team| carries_injuries(board.game, team))
}

#[must_use]
pub fn focus_ball<'a>(board: &Rc<Board<'a>>, id: BallId) -> Rc<Board<'a>> {
    match &board.balls.second {
        Some(second) if second.id() == id && board.balls.first.id() != id => {
            let balls = Balls {
                first: second.clone(),
                second: Some(board.balls.first.clone()),
            };
            Rc::new(board.with_balls(balls))
        }
        Some(_) | None => Rc::clone(board),
    }
}

#[must_use]
pub fn ball_focuses<'a>(board: &Rc<Board<'a>>) -> Vec<Rc<Board<'a>>> {
    board
        .balls
        .iter()
        .map(|ball| focus_ball(board, ball.id()))
        .collect()
}

#[must_use]
pub fn other_loose_ball(board: &Board) -> Option<Square> {
    board.balls.second.as_ref().and_then(BallView::loose_at)
}

#[must_use]
pub fn carried_by<'b>(board: &'b Board, player: PlayerId) -> Option<&'b BallView> {
    board
        .balls
        .iter()
        .find(|ball| ball.carrier().is_some_and(|carrier| carrier.id == player))
}

#[must_use]
pub const fn loose_ball(board: &Board) -> Option<Square> {
    first_ball(board).loose_at()
}

fn turns_left_of(m: &Match, team: TeamId) -> i32 {
    (m.format.rules.turns_per_half - get_turn_number(m, team)).max(0)
}

fn seat_of(m: &Match, team: TeamId) -> Seat {
    Seat {
        team,
        frame: m.frame(team).unwrap_or(NO_FRAME),
    }
}

fn lead_of(tally: Option<&Table<TeamId, i32>>, us: TeamId, rivals: &[Seat]) -> i32 {
    let points = |team| tally.map_or(0, |tally| tally.count(team));
    points(us)
        - rivals
            .iter()
            .map(|seat| points(seat.team))
            .max()
            .unwrap_or(0)
}

fn on_field(m: &Match, team: TeamId) -> impl Iterator<Item = FieldPlayer> {
    m.squad(team).filter_map(FieldPlayer::of)
}

fn occupants(ground: &Ground, everyone: &[FieldPlayer]) -> Cells<u8> {
    let mut occupant = Cells::default();
    for (place, player) in everyone.iter().enumerate() {
        if let Some(cell) = ground.cell(player.at) {
            occupant.put(cell, slot_of(place));
        }
    }
    occupant
}

struct Field {
    ground: Rc<Ground>,
    everyone: Rc<[FieldPlayer]>,
    occupant: Cells<u8>,
}

impl Field {
    fn ball_on(&self, id: BallId, slot: BallSlot) -> BallView {
        let Some(at) = slot.at else {
            return BallView::None { id };
        };
        let place = self
            .ground
            .cell(at)
            .and_then(|cell| usize::from(self.occupant.at(cell)).checked_sub(1));
        let holder = place
            .and_then(|place| self.everyone.get(place))
            .filter(|_| !slot.is_stray);
        match holder.filter(|holder| holder.is(Status::Active)) {
            Some(carrier) => BallView::Carried {
                id,
                at,
                carrier: carrier.clone(),
            },
            None => BallView::Loose { id, at },
        }
    }

    fn balls(&self, m: &Match) -> Balls {
        let mut views = (0..)
            .zip(&m.balls)
            .map(|(id, slot)| self.ball_on(id, *slot));
        Balls {
            first: views.next().unwrap_or(BallView::None { id: 0 }),
            second: views.next(),
        }
    }
}

struct Clock {
    turns_left: i32,
    lead: f64,
    goal_scale: f64,
}

fn clock_of(m: &Match, seat: Seat, rivals: &[Seat]) -> Clock {
    let is_pair = m.teams.len() == 2;
    let points = || f64::from(lead_of(m.points.as_ref(), seat.team, rivals)) / POINTS_PER_TOUCHDOWN;
    let is_our_turn = m.turn.team == Some(seat.team);
    Clock {
        turns_left: if is_our_turn {
            (m.format.rules.turns_per_half - m.turn.number).max(0)
        } else {
            0
        },
        lead: if is_pair {
            f64::from(lead_of(Some(&m.score), seat.team, rivals))
        } else {
            points()
        },
        goal_scale: if is_pair {
            FITTED_GOAL_SCALE
        } else {
            f64::from(seat.frame.arm.length) - 1.0
        },
    }
}

#[must_use]
pub fn read_board<'a>(game: &'a Match, us: TeamId, desk: &Rc<Desk>) -> Board<'a> {
    let ground = desk.ground(&game.format);
    let seat = seat_of(game, us);
    let rivals: Rc<[Seat]> = game
        .rivals_of(us)
        .into_iter()
        .map(|team| seat_of(game, team))
        .collect();
    let mut everyone: Vec<FieldPlayer> = on_field(game, us).collect();
    let our_count = everyone.len();
    everyone.extend(rivals.iter().flat_map(|seat| on_field(game, seat.team)));
    let marks = marks_of(&ground, everyone.get(our_count..).unwrap_or_default());
    let occupant = occupants(&ground, &everyone);
    let field = Field {
        ground,
        everyone: everyone.into(),
        occupant,
    };
    let balls = field.balls(game);
    let Field {
        ground,
        everyone,
        occupant,
    } = field;
    let Clock {
        turns_left,
        lead,
        goal_scale,
    } = clock_of(game, seat, &rivals);
    Board {
        game,
        desk: Rc::clone(desk),
        ground,
        us,
        seat,
        balls,
        weather: game.weather,
        rerolls: game
            .find_team(us)
            .map_or(0, |team| team_rerolls_left(game, team)),
        turns_left,
        opponent_turns_left: rivals
            .iter()
            .map(|seat| turns_left_of(game, seat.team))
            .max()
            .unwrap_or(0),
        half2: game.turn.is_half2,
        lead,
        goal_scale,
        memo: Drawer::default(),
        rivals,
        everyone,
        our_count,
        marks: Rc::new(marks),
        occupant,
        zones: OnceCell::new(),
        helpers: OnceCell::new(),
    }
}

#[must_use]
pub fn frame_of(board: &Board, team: TeamId) -> Frame {
    let rival = board.rivals.iter().find(|seat| seat.team == team);
    rival.unwrap_or(&board.seat).frame
}

#[must_use]
pub fn steps_to_score(frame: Frame, at: Square) -> i32 {
    let last = i32::from(frame.arm.length) - 1;
    match frame.heading {
        Heading::Right => last - at.column(),
        Heading::Left => at.column(),
        Heading::Down => last - at.row(),
        Heading::Up => at.row(),
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Offset {
    pub along: i32,
    pub across: i32,
}

#[must_use]
pub fn step_from(frame: Frame, at: Square, by: Offset) -> Square {
    let (x, y) = (at.column(), at.row());
    match frame.heading {
        Heading::Right => Square::of(x + by.along, y + by.across),
        Heading::Left => Square::of(x - by.along, y + by.across),
        Heading::Down => Square::of(x + by.across, y + by.along),
        Heading::Up => Square::of(x + by.across, y - by.along),
    }
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Centre {
    pub x: f64,
    pub y: f64,
}

#[must_use]
pub fn pitch_centre(format: &Format) -> Centre {
    Centre {
        x: f64::from(pitch_width(format) - 1) / 2.0,
        y: f64::from(pitch_height(format) - 1) / 2.0,
    }
}

const NEAR_EDGE: i32 = 2;

fn ring_off_pitch(format: &Format, at: Square, radius: i32) -> bool {
    let around = move |x| (-radius..=radius).map(move |y| (x, y));
    (-radius..=radius)
        .flat_map(around)
        .filter(|(x, y): &(i32, i32)| x.abs() == radius || y.abs() == radius)
        .any(|(x, y)| !on_pitch(format, Square::of(at.column() + x, at.row() + y)))
}

#[must_use]
pub fn sideline_gap(board: &Board, at: Square) -> i32 {
    let format = &board.game.format;
    if board.rivals.len() == 1 {
        return at.row().min(pitch_height(format) - 1 - at.row());
    }
    (0..NEAR_EDGE)
        .find(|gap| ring_off_pitch(format, at, gap + 1))
        .unwrap_or(NEAR_EDGE)
}

#[must_use]
pub fn across_gap(board: &Board, a: Square, b: Square) -> i32 {
    match board.seat.frame.heading {
        Heading::Right | Heading::Left => (a.row() - b.row()).abs(),
        Heading::Down | Heading::Up => (a.column() - b.column()).abs(),
    }
}

#[must_use]
pub fn forward_of(board: &Board, at: Square, by: Offset) -> Square {
    step_from(board.seat.frame, at, by)
}

#[must_use]
pub fn to_goal(board: &Board, at: Square) -> i32 {
    steps_to_score(board.seat.frame, at)
}

#[must_use]
pub fn to_goal_of(board: &Board, at: Square, team: TeamId) -> i32 {
    steps_to_score(frame_of(board, team), at)
}

#[must_use]
pub fn standing(player: &Player) -> bool {
    player.is(Status::Active)
}

#[must_use]
pub fn can_carry(player: &Player) -> bool {
    !player.has(Skill::NoBall)
}

#[must_use]
pub const fn carrier_of<'b>(board: &'b Board) -> Option<&'b FieldPlayer> {
    first_ball(board).carrier()
}

#[derive(Clone, Copy)]
pub struct BoardMove<'b> {
    pub player: &'b FieldPlayer,
    pub at: Square,
}

#[must_use]
pub fn project_board<'a>(board: &Board<'a>, moves: &[BoardMove]) -> Board<'a> {
    let players: Vec<FieldPlayer> = moves
        .iter()
        .map(|step| step.player.moved(step.at))
        .collect();
    board.with_players(&players)
}

#[must_use]
pub fn is_blitzing(board: &Board) -> bool {
    board
        .game
        .active
        .as_ref()
        .is_some_and(|active| active.action == Some(Action::Blitz))
}
