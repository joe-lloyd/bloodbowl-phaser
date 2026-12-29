use alloc::{rc::Rc, vec::Vec};
use core::cell::RefCell;

use domain::{
    kickoff::drive_effects::effective_ma,
    managers::movement_shared::movement_used,
    rules::{barricades::RECKLESS_CROSSING_TARGET, pitch_squares::barricade_between},
    skill::Skill,
    skills::{movement::rush_allowance, reroll_arbiter::skill_reroll_available},
    square::Square,
    state::{player::Player, words::Status},
};

pub use crate::found_route::{Route, squares_before_dice};
use crate::{
    board::{Board, FieldPlayer, other_loose_ball},
    cells::{Key, Line, Rows, key},
    chance::{Rerolls, d6, rerolls_for},
    desk::{Ground, Scratch},
    found_route::{Leg, Node, Walk},
    jumps::{Jumps, OVERS},
    route_rules::{Dodging, MAX_STEPS, Pickup, SquareRules, clear_at, kept_feet, kept_feet_jumping},
    zones::{Leaving, Zones},
};

const BETTER_BY: f64 = 1e-9;
const LINES: usize = 32;

#[must_use]
pub fn fall_risk(route: &Route) -> f64 {
    (1.0 - route.chance() - route.stopped()).max(0.0)
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct MovesLeft {
    pub normal: i32,
    pub rushes: i32,
}

#[must_use]
pub fn moves_left(board: &Board, player: &Player, extra_used: i32) -> MovesLeft {
    let ma = effective_ma(board.game, player);
    let has_to_rise = player.is(Status::Prone) && !player.has(Skill::JumpUp);
    let used = movement_used(board.game, player.id) + extra_used + if has_to_rise { ma.min(3) } else { 0 };
    MovesLeft { normal: (ma - used).max(0), rushes: (rush_allowance(player) - (used - ma).max(0)).max(0) }
}

#[derive(Clone, Copy)]
struct Plan {
    start: Key,
    steps: i32,
    normal: i32,
}

struct Search<'a> {
    rules: &'a SquareRules,
    zones: &'a Zones,
    ground: &'a Ground,
    scratch: &'a mut Scratch,
    plan: Plan,
    open: Rows,
    nodes: Vec<Node>,
    k: i32,
    rush: f64,
}

struct Offer {
    to: Key,
    chance: f64,
    node: u16,
}

#[derive(Clone, Copy)]
struct Source {
    cell: Key,
    chance: f64,
    node: u16,
}

struct Exit<'a> {
    row: i32,
    clears: &'a [f64; 36],
    free: f64,
}

impl<'a> Search<'a> {
    fn offer_next(&mut self, Offer { to, chance, node }: Offer) {
        let next = &mut *self.scratch.next;
        if chance > next.best.at(to) && chance > self.scratch.known.at(to) {
            next.best.put(to, chance);
            next.from.put(to, node);
            next.front.insert(to);
        }
    }

    fn offer_later(&mut self, Offer { to, chance, node }: Offer) {
        let later = &mut *self.scratch.later;
        if chance > later.best.at(to) && chance > self.scratch.known.at(to) {
            later.best.put(to, chance);
            later.from.put(to, node);
            later.front.insert(to);
        }
    }

    fn exit(&self, cell: Key) -> Option<Exit<'a>> {
        if self.zones.marks.at(cell) == 0 {
            return None;
        }
        let dodging = if self.k == 0 { Dodging::First } else { Dodging::Again };
        Some(Exit {
            row: SquareRules::row_from(self.zones, cell, dodging),
            clears: self.rules.clears_from(self.zones, cell),
            free: 1.0 - self.rules.grip(self.zones, cell, Leaving::Walk),
        })
    }

    fn step_chance(&self, exit: Option<&Exit>, from: Key, to: Key) -> f64 {
        let steady = self.rules.steady;
        let mut chance = self.rush;
        if self.ground.fenced.has(from) && barricade_between(&self.ground.format, from.square(), to.square()) {
            chance *= kept_feet(d6(RECKLESS_CROSSING_TARGET), steady);
        }
        if let Some(Exit { row, clears, free }) = exit {
            let clear = clear_at(clears, row + i32::from(self.zones.entering.at(to)));
            chance *= free * kept_feet(clear, steady);
        }
        if self.rules.ball == Some(to) {
            chance *= self.rules.landing.chance;
        }
        chance
    }

    fn walk_from(&mut self, source: Source) {
        let Source { cell, chance, node } = source;
        let near = self.open.near(cell);
        if near.is_empty() {
            return;
        }
        let is_plain = self.zones.marks.at(cell) == 0 && !self.ground.fenced.has(cell);
        if is_plain && !self.rules.ball.is_some_and(|ball| ball.is_beside(cell)) {
            let chance = chance * self.rush;
            for to in near {
                self.offer_next(Offer { to, chance, node });
            }
            return;
        }
        let exit = self.exit(cell);
        for to in near {
            let step = self.step_chance(exit.as_ref(), cell, to);
            self.offer_next(Offer { to, chance: chance * step, node });
        }
    }

    fn rushes(&self) -> f64 {
        let rush = |step: i32| if step >= self.plan.normal { self.rules.rush } else { 1.0 };
        rush(self.k) * rush(self.k + 1)
    }

    fn jump_from(&mut self, jumps: &Jumps, source: Source) {
        let Source { cell, chance, node } = source;
        let rushes = self.rushes();
        let free = 1.0 - self.rules.grip(self.zones, cell, Leaving::Jump);
        let open = self.open;
        for over in OVERS.iter().filter(|over| jumps.is_jumpable(&self.ground.open, cell.plus(over.over))) {
            for to in over.beyond.map(|step| cell.plus(step)).into_iter().filter(|to| open.has(*to)) {
                let kept = kept_feet_jumping(jumps.edge(self.zones, cell, to).clear, self.rules.steady);
                let landing = if self.rules.ball == Some(to) { self.rules.landing.chance } else { 1.0 };
                self.offer_later(Offer { to, chance: chance * rushes * free * kept * landing, node });
            }
        }
    }

    fn record(&mut self, source: Source) {
        let Source { cell, chance, node } = source;
        self.scratch.known.put(cell, chance);
        self.scratch.steps.put(cell, u8::try_from(self.k).unwrap_or(0));
        self.scratch.last.put(cell, node);
        self.scratch.reached.insert(cell);
        if chance >= 1.0 {
            self.open.remove(cell);
        }
    }

    fn visit(&mut self, cell: Key) {
        let chance = self.scratch.now.best.take(cell);
        let known = self.scratch.known.at(cell);
        if chance <= known {
            return;
        }
        let node = u16::try_from(self.nodes.len()).unwrap_or(0);
        self.nodes.push(Node { cell, from: self.scratch.now.from.at(cell) });
        let source = Source { cell, chance, node };
        if self.k > 0 && (known <= 0.0 || chance > known + BETTER_BY) {
            self.record(source);
        }
        if self.k == self.plan.steps || (self.k > 0 && self.rules.ball == Some(cell)) {
            return;
        }
        self.walk_from(source);
        let rules = self.rules;
        let is_in_time = self.k + 2 <= self.plan.steps;
        if let Some(jumps) = rules.jumps.as_ref().filter(|jumps| is_in_time && jumps.takeoff.has(cell)) {
            self.jump_from(jumps, source);
        }
    }

    fn spread(&mut self) {
        self.scratch.now.best.put(self.plan.start, 1.0);
        self.scratch.now.front.insert(self.plan.start);
        for k in 0..=self.plan.steps {
            self.k = k;
            self.rush = if k >= self.plan.normal { self.rules.rush } else { 1.0 };
            for line in 0..LINES {
                let front = self.scratch.now.front.line(line);
                for column in Line(front) {
                    self.visit(Key::on_line(line, column));
                }
            }
            self.scratch.now.front = Rows::default();
            self.scratch.turn_over();
        }
    }
}

pub struct Routes {
    ground: Rc<Ground>,
    reached: Rows,
    found: Vec<Route>,
}

impl Routes {
    pub fn iter(&self) -> impl Iterator<Item = &Route> {
        self.found.iter()
    }

    #[must_use]
    pub fn get(&self, at: Square) -> Option<&Route> {
        let cell = self.ground.cell(at).filter(|cell| self.reached.has(*cell))?;
        self.found.get(self.reached.rank(cell))
    }

    #[must_use]
    pub fn has(&self, at: Square) -> bool {
        self.ground.cell(at).is_some_and(|cell| self.reached.has(cell))
    }

    #[must_use]
    pub fn with_team_reroll(&self, rerolls: Rerolls) -> Self {
        let rerolls = rerolls.with_team();
        Self {
            ground: Rc::clone(&self.ground),
            reached: self.reached,
            found: self.found.iter().map(|route| route.with_rerolls(rerolls)).collect(),
        }
    }
}

struct Reached {
    cell: Key,
    node: u16,
    steps: i32,
    is_certain: bool,
}

fn take_reached(scratch: &mut Scratch, start: Key) -> (Rows, Vec<Reached>) {
    let mut reached = core::mem::take(&mut scratch.reached);
    let mut found = Vec::with_capacity(reached.size());
    for cell in reached.iter() {
        let is_certain = scratch.known.take(cell) >= 1.0;
        let steps = i32::from(scratch.steps.take(cell));
        found.push(Reached { cell, node: scratch.last.at(cell), steps, is_certain });
    }
    reached.remove(start);
    found.retain(|reached| reached.cell != start);
    (reached, found)
}

fn search_routes(board: &Board, rules: SquareRules, plan: Plan) -> Routes {
    let mut scratch = board.desk.scratch.borrow_mut();
    let zones = Rc::clone(board.zones());
    let ground = Rc::clone(&board.ground);
    let mut open = board.free_cells();
    if let Some(cell) = other_loose_ball(board).and_then(|at| ground.cell(at)) {
        open.remove(cell);
    }
    let mut search = Search {
        rules: &rules,
        zones: &zones,
        ground: &ground,
        scratch: &mut scratch,
        plan,
        open,
        nodes: Vec::with_capacity(open.size()),
        k: 0,
        rush: 1.0,
    };
    search.spread();
    let nodes = core::mem::take(&mut search.nodes);
    let (reached, cells) = take_reached(&mut scratch, plan.start);
    let rerolls = rules.rerolls;
    let walk = Rc::new(Walk {
        rules,
        zones,
        ground: Rc::clone(&ground),
        nodes,
        start: plan.start,
        normal: plan.normal,
        rolls: RefCell::default(),
    });
    let route = |Reached { node, steps, is_certain, .. }: Reached| {
        Route::walked(Leg { walk: Rc::clone(&walk), node, is_certain, rerolls }, steps)
    };
    Routes { ground, reached, found: cells.into_iter().map(route).collect() }
}

fn may_reroll_walk(board: &Board, player: &Player) -> bool {
    [Skill::Dodge, Skill::SureFeet]
        .into_iter()
        .any(|skill| player.has(skill) && skill_reroll_available(board.game, player.id, skill))
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Terms {
    pub pickup: Pickup,
    pub extra_used: i32,
}

#[must_use]
pub fn routes_for(board: &Board, player: &FieldPlayer, terms: Terms) -> Routes {
    let MovesLeft { normal, rushes } = moves_left(board, player, terms.extra_used);
    let plan = Plan { start: key(player.at), steps: MAX_STEPS.min(normal + rushes), normal };
    let rules = SquareRules::of(board, player, terms.pickup);
    let walking = rules.jumps.is_some().then(|| rules.without_jumps());
    let mut routes = search_routes(board, rules, plan);
    let Some(walking) = walking.filter(|_| may_reroll_walk(board, player)) else {
        return routes;
    };
    if !routes.iter().any(Route::does_jump) {
        return routes;
    }
    let walks = search_routes(board, walking, plan);
    for route in routes.found.iter_mut().filter(|route| route.does_jump()) {
        if let Some(walk) = walks.get(route.to).filter(|walk| walk.chance() >= route.chance()) {
            *route = walk.clone();
        }
    }
    routes
}

#[must_use]
pub fn with_team_reroll(board: &Board, routes: &Routes, player: &Player) -> Routes {
    let is_available = |skill| skill_reroll_available(board.game, player.id, skill);
    routes.with_team_reroll(rerolls_for(player, is_available))
}
