use alloc::{rc::Rc, vec::Vec};
use core::cell::{Cell, RefCell};

use domain::{
    rules::{barricades::RECKLESS_CROSSING_TARGET, pitch_squares::barricade_between},
    square::Square,
};

use crate::{
    cells::{Key, Rows},
    chance::{CERTAIN, IMPOSSIBLE, Outcome, Rerolls, RollKind, RollTarget, chain_outcome, d6},
    desk::{Ground, NodeId, OnWave},
    route_rules::{Dodging, MAX_STEPS, SquareRules, clear_at},
    zones::{Leaving, Zones},
};

#[derive(Clone, Copy)]
pub(crate) struct Node {
    pub(crate) cell: Key,
    pub(crate) from: NodeId,
    pub(crate) has_jumped: bool,
}

pub(crate) struct Walk {
    pub(crate) rules: SquareRules,
    pub(crate) zones: Rc<Zones>,
    pub(crate) ground: Rc<Ground>,
    pub(crate) nodes: Vec<Node>,
    pub(crate) waves: Vec<Rows>,
    pub(crate) start: Key,
    pub(crate) normal: i32,
    pub(crate) rolls: RefCell<Vec<RollTarget>>,
}

const LONGEST: usize = 16;
const _: () = assert!(MAX_STEPS == 16);

struct Trail {
    cells: [Key; LONGEST],
    first: usize,
}

impl Trail {
    fn iter(&self) -> impl Iterator<Item = Key> {
        self.cells.iter().skip(self.first).copied()
    }
}

struct Stride<'a> {
    walk: &'a Walk,
    rolls: &'a mut Vec<RollTarget>,
    from: Key,
    used: i32,
    dodging: Dodging,
}

impl Stride<'_> {
    fn rush(&mut self, used: i32) {
        if used >= self.walk.normal {
            let rules = &self.walk.rules;
            let target = rules.rush_target;
            let movement = rules.check_in_place(d6(target));
            self.rolls.push(RollTarget {
                movement,
                ..RollTarget::of(RollKind::Rush, target)
            });
        }
    }

    fn dodge(&mut self, to: Key) {
        let Walk { rules, zones, .. } = self.walk;
        if zones.marks.at(self.from) == 0 {
            return;
        }
        let row =
            SquareRules::row_from(zones, self.from, self.dodging) + i32::from(zones.markers.at(to));
        let clear = clear_at(rules.clears_from(zones, self.from), row);
        self.rolls.push(RollTarget {
            movement: rules.check_leaving(zones, (self.from, Leaving::Walk), clear),
            no_skill_reroll: zones.tackled.has(self.from),
            ..RollTarget::of(RollKind::Dodge, rules.dodge_target(row))
        });
        self.dodging = Dodging::Again;
    }

    fn cross(&mut self, to: Key) {
        if self.walk.crosses(self.from, to) {
            let movement = self.walk.rules.check_in_place(d6(RECKLESS_CROSSING_TARGET));
            self.rolls.push(RollTarget {
                movement,
                ..RollTarget::of(RollKind::Barricade, RECKLESS_CROSSING_TARGET)
            });
        }
    }

    fn jump(&mut self, to: Key) {
        self.rush(self.used);
        self.rush(self.used + 1);
        let Walk { rules, zones, .. } = self.walk;
        if let Some(edge) = rules
            .jumps
            .as_ref()
            .map(|jumps| jumps.edge(zones, self.from, to))
        {
            let movement = rules.check_leaving(zones, (self.from, Leaving::Jump), edge.clear);
            self.rolls.push(RollTarget {
                movement,
                ..RollTarget::of(RollKind::Jump, edge.target)
            });
        }
        self.used += 2;
    }

    fn step(&mut self, to: Key) {
        self.rush(self.used);
        self.dodge(to);
        self.cross(to);
        self.used += 1;
    }

    fn go(&mut self, to: Key) {
        if self.from.is_beside(to) {
            self.step(to);
        } else {
            self.jump(to);
        }
        let landing = self.walk.rules.landing;
        if self.walk.rules.ball == Some(to) {
            self.rolls
                .push(RollTarget::of(landing.kind, landing.target));
        }
        self.from = to;
    }
}

impl Walk {
    fn crosses(&self, from: Key, to: Key) -> bool {
        self.ground.fenced.has(from)
            && barricade_between(&self.ground.format, from.square(), to.square())
    }

    pub(crate) fn node(&self, id: NodeId) -> Option<Node> {
        let Some(OnWave { level, cell }) = id.wave() else {
            return self.nodes.get(id.place()).copied();
        };
        let before = level.checked_sub(1)?;
        let last = self.waves.get(usize::from(before))?;
        let is_open = |from: &Key| self.zones.marks.at(*from) == 0 && !self.crosses(*from, cell);
        let from = NodeId::on_wave(OnWave {
            level: before,
            cell: last.near(cell).find(is_open)?,
        });
        Some(Node {
            cell,
            from,
            has_jumped: false,
        })
    }

    fn trail(&self, node: NodeId) -> Trail {
        let mut trail = Trail {
            cells: [Key::default(); LONGEST],
            first: LONGEST,
        };
        let mut place = node;
        while let Some(node) = self.node(place).filter(|_| trail.first > 0) {
            trail.first -= 1;
            if let Some(cell) = trail.cells.get_mut(trail.first) {
                *cell = node.cell;
            }
            place = node.from;
        }
        trail
    }

    fn rolls_to(&self, node: NodeId, rolls: &mut Vec<RollTarget>) {
        rolls.clear();
        let mut stride = Stride {
            walk: self,
            rolls,
            from: self.start,
            used: 0,
            dodging: Dodging::First,
        };
        for to in self.trail(node).iter() {
            stride.go(to);
        }
    }

    fn outcome_at(&self, node: NodeId, rerolls: &Rerolls) -> Outcome {
        let mut rolls = self.rolls.borrow_mut();
        self.rolls_to(node, &mut rolls);
        chain_outcome(&rolls, rerolls)
    }
}

#[derive(Clone)]
pub(crate) struct Leg {
    pub(crate) walk: Rc<Walk>,
    pub(crate) node: NodeId,
    pub(crate) is_certain: bool,
    pub(crate) rerolls: Rerolls,
}

struct Told {
    path: Vec<Square>,
    rolls: Vec<RollTarget>,
}

#[derive(Clone)]
enum Way {
    Walked(Leg),
    Told(Rc<Told>),
}

#[derive(Clone)]
pub struct Route {
    pub to: Square,
    pub squares: i32,
    way: Way,
    outcome: Cell<Outcome>,
}

const SURE: Outcome = Outcome {
    success: CERTAIN,
    held: IMPOSSIBLE,
};
const NOT_YET: Outcome = Outcome {
    success: -1.0,
    held: IMPOSSIBLE,
};

impl Route {
    pub(crate) const fn walked(leg: Leg, to: Square, squares: i32) -> Self {
        let outcome = Cell::new(if leg.is_certain { SURE } else { NOT_YET });
        Self {
            to,
            squares,
            way: Way::Walked(leg),
            outcome,
        }
    }

    #[must_use]
    pub fn standing(to: Square, chance: f64) -> Self {
        let told = Told {
            path: Vec::new(),
            rolls: Vec::new(),
        };
        let outcome = Cell::new(Outcome {
            success: chance,
            held: IMPOSSIBLE,
        });
        Self {
            to,
            squares: 0,
            way: Way::Told(Rc::new(told)),
            outcome,
        }
    }

    #[must_use]
    pub fn plain(&self) -> Self {
        let told = Told {
            path: self.path(),
            rolls: self.rolls(),
        };
        let outcome = Cell::new(Outcome {
            success: self.chance(),
            held: IMPOSSIBLE,
        });
        Self {
            to: self.to,
            squares: self.squares,
            way: Way::Told(Rc::new(told)),
            outcome,
        }
    }

    #[must_use]
    pub fn path(&self) -> Vec<Square> {
        match &self.way {
            Way::Walked(leg) => leg.walk.trail(leg.node).iter().map(Key::square).collect(),
            Way::Told(told) => told.path.clone(),
        }
    }

    #[must_use]
    pub fn first_step(&self) -> Option<Square> {
        match &self.way {
            Way::Walked(leg) => leg.walk.trail(leg.node).iter().next().map(Key::square),
            Way::Told(told) => told.path.first().copied(),
        }
    }

    #[must_use]
    pub fn rolls(&self) -> Vec<RollTarget> {
        match &self.way {
            Way::Walked(leg) if leg.is_certain => Vec::new(),
            Way::Walked(leg) => {
                let mut rolls = Vec::new();
                leg.walk.rolls_to(leg.node, &mut rolls);
                rolls
            }
            Way::Told(told) => told.rolls.clone(),
        }
    }

    fn outcome(&self) -> Outcome {
        if self.outcome.get().success < 0.0
            && let Way::Walked(leg) = &self.way
        {
            self.outcome
                .set(leg.walk.outcome_at(leg.node, &leg.rerolls));
        }
        self.outcome.get()
    }

    #[must_use]
    pub fn chance(&self) -> f64 {
        self.outcome().success
    }

    #[must_use]
    pub fn stopped(&self) -> f64 {
        self.outcome().held
    }

    #[must_use]
    pub fn does_jump(&self) -> bool {
        match &self.way {
            Way::Walked(leg) => leg.walk.node(leg.node).is_some_and(|node| node.has_jumped),
            Way::Told(_) => false,
        }
    }

    #[must_use]
    pub fn with_rerolls(&self, rerolls: Rerolls) -> Self {
        match &self.way {
            Way::Walked(leg) if !leg.is_certain => {
                let way = Way::Walked(Leg {
                    rerolls,
                    ..leg.clone()
                });
                Self {
                    to: self.to,
                    squares: self.squares,
                    way,
                    outcome: Cell::new(NOT_YET),
                }
            }
            Way::Walked(_) | Way::Told(_) => self.clone(),
        }
    }
}

#[must_use]
pub fn squares_before_dice(route: &Route) -> usize {
    let Way::Walked(leg) = &route.way else {
        return 0;
    };
    let walk = &*leg.walk;
    let mut from = walk.start;
    let is_free = |(open, to): &(i32, Key)| {
        let from = core::mem::replace(&mut from, *to);
        from.is_beside(*to)
            && *open < walk.normal
            && walk.zones.marks.at(from) == 0
            && walk.rules.ball != Some(*to)
            && !walk.crosses(from, *to)
    };
    (0..)
        .zip(walk.trail(leg.node).iter())
        .take_while(is_free)
        .count()
}
