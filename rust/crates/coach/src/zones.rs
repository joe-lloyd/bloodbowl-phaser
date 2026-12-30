use alloc::{rc::Rc, vec::Vec};

use domain::{skill::Skill, square::Square, state::words::Stat};

use crate::{
    cells::{Cells, Key, Rows, key},
    chance::d6,
    desk::Ground,
    field_player::FieldPlayer,
};

#[derive(Clone, Copy)]
struct Gripper {
    at: Square,
    strength: i32,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Leaving {
    Walk,
    Jump,
}

#[derive(Clone, Default)]
pub struct Marks {
    counts: Cells<u8>,
    marked: Rows,
}

impl Marks {
    #[must_use]
    pub fn at(&self, cell: Key) -> u8 {
        self.counts.at(cell)
    }

    #[must_use]
    pub const fn marked(&self) -> &Rows {
        &self.marked
    }

    pub fn add(&mut self, cell: Key) {
        self.counts.count(cell);
        self.marked.insert(cell);
    }

    pub fn take_one(&mut self, cell: Key) {
        let left = self.counts.at(cell).wrapping_sub(1);
        self.counts.put(cell, left);
        if left == 0 {
            self.marked.remove(cell);
        } else {
            self.marked.insert(cell);
        }
    }
}

pub struct Zones {
    pub marks: Rc<Marks>,
    pub entering: Cells<i8>,
    pub markers: Cells<u8>,
    pub standing: Cells<u8>,
    pub tails: Rows,
    pub tackled: Rows,
    pub dives: Rows,
    pub has_dives: bool,
    walk_grips: Vec<Gripper>,
    jump_grips: Vec<Gripper>,
}

#[must_use]
pub fn marks_of(ground: &Ground, theirs: &[FieldPlayer]) -> Marks {
    let mut marks = Marks::default();
    for opponent in theirs.iter().filter(|opponent| opponent.has_tackle_zone()) {
        for near in ground.open.near(key(opponent.at)) {
            marks.add(near);
        }
    }
    marks
}

impl Zones {
    #[must_use]
    pub fn of(marks: &Rc<Marks>, theirs: &[FieldPlayer]) -> Self {
        let mut zones = Self {
            marks: Rc::clone(marks),
            entering: marks.counts.signed(),
            markers: Cells::default(),
            standing: Cells::default(),
            tails: Rows::default(),
            tackled: Rows::default(),
            dives: Rows::default(),
            has_dives: false,
            walk_grips: Vec::new(),
            jump_grips: Vec::new(),
        };
        for opponent in theirs.iter().filter(|opponent| opponent.has_tackle_zone()) {
            zones.count(opponent);
            zones.hinder(opponent);
        }
        zones.walk_grips.clone_from(&zones.jump_grips);
        zones
            .walk_grips
            .sort_by_key(|gripper| (gripper.at.y, gripper.at.x));
        zones
    }

    fn count(&mut self, opponent: &FieldPlayer) {
        let home = key(opponent.at);
        let is_titchy = opponent.has(Skill::Titchy);
        for step in [-33, -32, -31, -1, 1, 31, 32, 33] {
            let near = home.plus(step);
            self.standing.count(near);
            if is_titchy {
                self.entering
                    .put(near, self.entering.at(near).wrapping_sub(1));
            } else {
                self.markers.count(near);
            }
        }
    }

    fn hinder(&mut self, opponent: &FieldPlayer) {
        let home = key(opponent.at);
        if opponent.has(Skill::PrehensileTail) {
            self.tails.insert_near(home);
        }
        if opponent.has(Skill::Tackle) {
            self.tackled.insert_near(home);
        }
        if opponent.has(Skill::DivingTackle) {
            self.dives.insert_near(home);
            self.has_dives = true;
        }
        if opponent.has(Skill::Tentacles) {
            self.jump_grips.push(Gripper {
                at: opponent.at,
                strength: opponent.stats.get(Stat::St),
            });
        }
    }

    #[must_use]
    pub fn grip(&self, from: Key, strength: i32, leaving: Leaving) -> f64 {
        let grips = match leaving {
            Leaving::Walk => &self.walk_grips,
            Leaving::Jump => &self.jump_grips,
        };
        if grips.is_empty() {
            return 0.0;
        }
        let here = from.square();
        let holder = grips.iter().find(|gripper| gripper.at.is_beside(here));
        holder.map_or(0.0, |gripper| d6(6 + strength - gripper.strength))
    }
}
