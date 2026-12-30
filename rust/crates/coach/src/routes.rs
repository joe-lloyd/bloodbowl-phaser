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
    cells::{Cells, Key, Line, Near, Rows, key},
    chance::{Rerolls, d6, rerolls_for},
    desk::{Arrival, Ground, Layer, Scratch},
    found_route::{Leg, Node, Walk},
    jumps::{Jumps, OVERS},
    route_rules::{Dodging, MAX_STEPS, Pickup, SquareRules, clear_at},
    zones::{Leaving, Zones},
};

const BETTER_BY: f64 = 1e-9;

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
    now: &'a mut Layer,
    next: &'a mut Layer,
    later: &'a mut Layer,
    seen: &'a mut Cells<Arrival>,
    plan: Plan,
    open: Rows,
    reached: Rows,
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

fn put(layer: &mut Layer, Offer { to, chance, node }: Offer) {
    if chance > layer.best.at(to).chance {
        layer.best.put(to, Arrival { chance, node, steps: 0 });
        layer.front.insert(to);
    }
}

impl<'a> Search<'a> {
    fn does_improve(&self, to: Key, chance: f64) -> bool {
        let seen = self.seen.at(to).chance;
        chance > if seen > 0.0 { seen } else { self.now.best.at(to).chance }
    }

    fn exit(&self, cell: Key) -> Exit<'a> {
        let dodging = if self.k == 0 { Dodging::First } else { Dodging::Again };
        Exit {
            row: SquareRules::row_from(self.zones, cell, dodging),
            clears: self.rules.clears_from(self.zones, cell),
            free: 1.0 - self.rules.grip(self.zones, cell, Leaving::Walk),
        }
    }

    fn step_chance(&self, exit: Option<&Exit>, from: Key, to: Key) -> f64 {
        let mut chance = self.rush;
        if self.ground.fenced.has(from) && barricade_between(&self.ground.format, from.square(), to.square()) {
            chance *= self.rules.kept_feet(d6(RECKLESS_CROSSING_TARGET));
        }
        if let Some(Exit { row, clears, free }) = exit {
            let clear = clear_at(clears, row + i32::from(self.zones.entering.at(to)));
            chance *= free * self.rules.kept_feet(clear);
        }
        if self.rules.ball == Some(to) {
            chance *= self.rules.landing.chance;
        }
        chance
    }

    fn walk_surely(&mut self, near: Near, node: u16) {
        for to in near {
            self.next.best.put(to, Arrival { chance: 1.0, node, steps: 0 });
            self.next.front.insert(to);
            self.open.remove(to);
        }
    }

    fn walk_evenly(&mut self, near: Near, source: Source) {
        let chance = source.chance * self.rush;
        if chance >= 1.0 {
            self.walk_surely(near, source.node);
            return;
        }
        for to in near {
            if self.does_improve(to, chance) {
                put(self.next, Offer { to, chance, node: source.node });
            }
        }
    }

    fn walk_from(&mut self, source: Source) {
        let Source { cell, chance, node } = source;
        let near = self.open.near(cell);
        if near.is_empty() {
            return;
        }
        let is_marked = self.zones.marks.at(cell) > 0;
        let is_by_the_ball = self.rules.ball.is_some_and(|ball| ball.is_beside(cell));
        if !is_marked && !is_by_the_ball && !self.ground.fenced.has(cell) {
            self.walk_evenly(near, source);
            return;
        }
        let exit = is_marked.then(|| self.exit(cell));
        for to in near {
            let chance = chance * self.step_chance(exit.as_ref(), cell, to);
            if self.does_improve(to, chance) {
                put(self.next, Offer { to, chance, node });
            }
            if chance >= 1.0 {
                self.open.remove(to);
            }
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
                let kept = self.rules.kept_feet_jumping(jumps.edge(self.zones, cell, to).clear);
                let landing = if self.rules.ball == Some(to) { self.rules.landing.chance } else { 1.0 };
                let chance = chance * rushes * free * kept * landing;
                if self.does_improve(to, chance) {
                    put(self.later, Offer { to, chance, node });
                }
            }
        }
    }

    fn has_jumped(&self, cell: Key, from: u16) -> bool {
        let before = self.nodes.get(usize::from(from)).filter(|_| self.rules.jumps.is_some());
        before.is_some_and(|before| before.has_jumped || !before.cell.is_beside(cell))
    }

    fn visit(&mut self, cell: Key) {
        let Arrival { chance, node: from, .. } = self.now.best.take(cell);
        let known = self.seen.at(cell).chance;
        if chance <= known {
            return;
        }
        let node = u16::try_from(self.nodes.len()).unwrap_or(0);
        self.nodes.push(Node { cell, from, has_jumped: self.has_jumped(cell, from) });
        if self.k > 0 && (known <= 0.0 || chance > known + BETTER_BY) {
            let steps = u8::try_from(self.k).unwrap_or(0);
            self.seen.put(cell, Arrival { chance, node, steps });
            self.reached.insert(cell);
        }
        if self.k == self.plan.steps || (self.k > 0 && self.rules.ball == Some(cell)) {
            return;
        }
        let source = Source { cell, chance, node };
        self.walk_from(source);
        let rules = self.rules;
        let is_in_time = self.k + 2 <= self.plan.steps;
        if let Some(jumps) = rules.jumps.as_ref().filter(|jumps| is_in_time && jumps.takeoff.has(cell)) {
            self.jump_from(jumps, source);
        }
    }

    fn turned_over(self) -> Self {
        let (now, next, later) = (self.next, self.later, self.now);
        later.front = Rows::default();
        Self { now, next, later, ..self }
    }

    fn spread(mut self) -> Self {
        self.now.best.put(self.plan.start, Arrival { chance: 1.0, node: 0, steps: 0 });
        self.now.front.insert(self.plan.start);
        for k in 0..=self.plan.steps {
            self.k = k;
            self.rush = if k >= self.plan.normal { self.rules.rush } else { 1.0 };
            for line in self.ground.lines() {
                for column in Line(self.now.front.line(line)) {
                    self.visit(Key::on_line(line, column));
                }
            }
            self = self.turned_over();
        }
        self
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

fn take_routes(seen: &mut Cells<Arrival>, reached: &Rows, walk: &Rc<Walk>) -> Vec<Route> {
    let mut found = Vec::with_capacity(reached.size());
    let rerolls = walk.rules.rerolls;
    for line in walk.ground.lines() {
        for column in Line(reached.line(line)) {
            let cell = Key::on_line(line, column);
            let Arrival { chance, node, steps } = seen.take(cell);
            let leg = Leg { walk: Rc::clone(walk), node, is_certain: chance >= 1.0, rerolls };
            found.push(Route::walked(leg, cell.square(), i32::from(steps)));
        }
    }
    found
}

fn free_cells(board: &Board) -> Rows {
    let mut open = board.free_cells();
    if let Some(cell) = other_loose_ball(board).and_then(|at| board.ground.cell(at)) {
        open.remove(cell);
    }
    open
}

fn search_routes(board: &Board, rules: SquareRules, plan: Plan) -> Routes {
    let mut scratch = board.desk.scratch.borrow_mut();
    let Scratch { now, next, later, seen } = &mut *scratch;
    let zones = Rc::clone(board.zones());
    let ground = Rc::clone(&board.ground);
    let open = free_cells(board);
    let search = Search {
        rules: &rules,
        zones: &zones,
        ground: &ground,
        now,
        next,
        later,
        seen,
        plan,
        open,
        reached: Rows::default(),
        nodes: Vec::with_capacity(open.size()),
        k: 0,
        rush: 1.0,
    };
    let Search { mut reached, nodes, .. } = search.spread();
    if reached.has(plan.start) {
        reached.remove(plan.start);
        seen.take(plan.start);
    }
    let walk = Rc::new(Walk {
        rules,
        zones,
        ground: Rc::clone(&ground),
        nodes,
        start: plan.start,
        normal: plan.normal,
        rolls: RefCell::default(),
    });
    Routes { found: take_routes(seen, &reached, &walk), ground, reached }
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
    let walking = (rules.jumps.is_some() && may_reroll_walk(board, player)).then(|| rules.without_jumps());
    let mut routes = search_routes(board, rules, plan);
    let Some(walking) = walking.filter(|_| routes.iter().any(Route::does_jump)) else {
        return routes;
    };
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
