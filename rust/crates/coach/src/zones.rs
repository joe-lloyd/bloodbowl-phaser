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

pub struct Zones {
    pub marks: Rc<Cells<u8>>,
    pub entering: Cells<i8>,
    pub markers: Cells<u8>,
    pub standing: Cells<u8>,
    pub marked: Rows,
    pub tails: Rows,
    pub tackled: Rows,
    pub dives: Rows,
    pub has_dives: bool,
    walk_grips: Vec<Gripper>,
    jump_grips: Vec<Gripper>,
}

#[must_use]
pub fn marks_of(ground: &Ground, theirs: &[FieldPlayer]) -> Cells<u8> {
    let mut marks = Cells::default();
    for opponent in theirs.iter().filter(|opponent| opponent.has_tackle_zone()) {
        for near in ground.open.near(key(opponent.at)) {
            marks.count(near);
        }
    }
    marks
}

impl Zones {
    #[must_use]
    pub fn of(marks: &Rc<Cells<u8>>, theirs: &[FieldPlayer]) -> Self {
        let mut zones = Self {
            marks: Rc::clone(marks),
            entering: marks.signed(),
            markers: Cells::default(),
            standing: Cells::default(),
            marked: Rows::default(),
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
        zones.walk_grips.sort_by_key(|gripper| (gripper.at.y, gripper.at.x));
        zones
    }

    fn count(&mut self, opponent: &FieldPlayer) {
        let home = key(opponent.at);
        let is_titchy = opponent.has(Skill::Titchy);
        for step in [-33, -32, -31, -1, 1, 31, 32, 33] {
            let near = home.plus(step);
            self.standing.count(near);
            if self.marks.at(near) > 0 {
                self.marked.insert(near);
            }
            if is_titchy {
                self.entering.put(near, self.entering.at(near).wrapping_sub(1));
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
            self.jump_grips.push(Gripper { at: opponent.at, strength: opponent.stats.get(Stat::St) });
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
