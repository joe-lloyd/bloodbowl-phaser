use domain::{
    rules::{
        jump::may_jump_anything,
        roll_preview::{JumpMarks, jump_target_for},
    },
    state::{player::Player, words::Status},
};

use crate::{
    board::Board,
    cells::{Key, Rows, key},
    chance::d6,
    zones::Zones,
};

const MARKS: usize = 9;
const MARK_ROWS: i32 = 9;
const PENALTIES: usize = 2 * MARKS;
const DIVE: i32 = -2;

#[derive(Clone, Copy)]
pub(crate) struct Over {
    pub(crate) over: i16,
    pub(crate) beyond: [i16; 3],
}

pub(crate) const OVERS: [Over; 8] = [
    Over {
        over: -33,
        beyond: [-66, -34, -65],
    },
    Over {
        over: -1,
        beyond: [-2, -34, 30],
    },
    Over {
        over: 31,
        beyond: [62, 30, 63],
    },
    Over {
        over: -32,
        beyond: [-64, -65, -63],
    },
    Over {
        over: 32,
        beyond: [64, 63, 65],
    },
    Over {
        over: -31,
        beyond: [-62, -30, -63],
    },
    Over {
        over: 1,
        beyond: [2, -30, 34],
    },
    Over {
        over: 33,
        beyond: [66, 34, 65],
    },
];

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct JumpEdge {
    pub target: i32,
    pub clear: f64,
}

#[derive(Clone)]
pub struct Jumps {
    pub is_leaper: bool,
    pub downed: Rows,
    pub takeoff: Rows,
    targets: [i32; PENALTIES],
    clears: [f64; PENALTIES],
    dive_clears: [f64; PENALTIES],
}

fn is_down(player: &Player) -> bool {
    player.is(Status::Prone) || player.is(Status::Stunned)
}

fn targets_with(player: &Player, extra: i32) -> [i32; PENALTIES] {
    let mut targets = [0; PENALTIES];
    for (place, target) in (0..).zip(&mut targets) {
        let marks = JumpMarks {
            leaving: place % MARK_ROWS,
            landing: 0,
            tail: place >= MARK_ROWS,
        };
        *target = jump_target_for(player, marks, extra);
    }
    targets
}

#[must_use]
pub fn jumps_for(board: &Board, player: &Player) -> Option<Jumps> {
    let is_leaper = may_jump_anything(player);
    let mut downed = Rows::default();
    let mut takeoff = if is_leaper {
        board.ground.open
    } else {
        Rows::default()
    };
    for lying in board.everyone().iter().filter(|other| is_down(other)) {
        downed.insert(key(lying.at));
        takeoff.insert_near(key(lying.at));
    }
    if !is_leaper && downed.is_empty() {
        return None;
    }
    let targets = targets_with(player, 0);
    Some(Jumps {
        is_leaper,
        downed,
        takeoff,
        targets,
        clears: targets.map(d6),
        dive_clears: targets_with(player, DIVE).map(d6),
    })
}

impl Jumps {
    #[must_use]
    pub fn is_jumpable(&self, open: &Rows, over: Key) -> bool {
        open.has(over) && (self.is_leaper || self.downed.has(over))
    }

    #[must_use]
    pub fn edge(&self, zones: &Zones, from: Key, to: Key) -> JumpEdge {
        let marks = usize::from(zones.standing.at(from).max(zones.standing.at(to)));
        let place = marks + if zones.tails.has(from) { MARKS } else { 0 };
        let clears = if zones.dives.has(from) {
            &self.dive_clears
        } else {
            &self.clears
        };
        JumpEdge {
            target: self.targets.get(place).copied().unwrap_or(0),
            clear: clears.get(place).copied().unwrap_or(0.0),
        }
    }
}
