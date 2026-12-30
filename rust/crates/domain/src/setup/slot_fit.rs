use crate::{
    commands::DeploymentRole, rules::team_value::player_value, skill::Skill, square::Square,
    state::player::Player, variants::Frame,
};

const BIG_GUY_STRENGTH: i8 = 5;
const BIG_GUY_BACK: f64 = 0.5;
const SLOW_BACK: f64 = 0.15;
const BIG_GUY_PER_LANE_OFF_CENTRE: f64 = 0.8;
const STRENGTH_PER_LANE_OFF_CENTRE: f64 = 0.02;
const KICKING_WIDE: f64 = 1.5;
const KICKING_TOUCHLINE: f64 = 3.0;
const KICKING_EXPOSED: f64 = 4.0;
const SHELTERED_DEPTH: f64 = 2.0;
const LINEMAN_VALUE: f64 = 50_000.0;
const FULLY_ARMOURED: f64 = 11.0;
const AVERAGE_PACE: f64 = 6.0;
const CENTRE_LANE: i32 = 1;
const GOLD_PER_POINT: f64 = 20_000.0;

const STEADYING: &[Skill] = &[Skill::Block, Skill::Dodge, Skill::StandFirm];
const UNRELIABLE: &[Skill] = &[
    Skill::ReallyStupid,
    Skill::BoneHead,
    Skill::TakeRoot,
    Skill::AnimalSavagery,
    Skill::UnchannelledFury,
];
const TACKLERS: &[Skill] = &[Skill::Tackle, Skill::DivingTackle];

struct Taste {
    pace: f64,
    strength: f64,
    agility: f64,
    armour: f64,
    skills: &'static [(f64, &'static [Skill])],
}

const NO_TASTE: Taste = Taste {
    pace: 0.0,
    strength: 0.0,
    agility: 0.0,
    armour: 0.0,
    skills: &[],
};

const fn receiving(role: DeploymentRole) -> Taste {
    match role {
        DeploymentRole::Line => Taste {
            strength: 0.75,
            armour: 0.25,
            skills: &[
                (0.5, &[Skill::Block, Skill::Guard]),
                (0.25, &[Skill::StandFirm, Skill::MightyBlow]),
                (-0.75, &[Skill::SureHands, Skill::Catch]),
            ],
            ..NO_TASTE
        },
        DeploymentRole::Support => Taste {
            pace: 0.25,
            strength: 0.5,
            skills: &[
                (0.5, &[Skill::Block]),
                (0.25, &[Skill::Guard, Skill::Dodge]),
            ],
            ..NO_TASTE
        },
        DeploymentRole::Flank => Taste {
            pace: 0.5,
            agility: 0.5,
            skills: &[
                (0.75, &[Skill::Catch]),
                (0.25, &[Skill::Sprint, Skill::SureFeet, Skill::Dodge]),
                (-2.5, &[Skill::NoBall]),
                (-1.0, UNRELIABLE),
            ],
            ..NO_TASTE
        },
        DeploymentRole::Deep => Taste {
            pace: 0.25,
            agility: 0.5,
            skills: &[
                (1.25, &[Skill::SureHands]),
                (0.75, &[Skill::BigHand]),
                (0.5, &[Skill::ExtraArms, Skill::Catch]),
                (0.25, &[Skill::Dodge]),
                (-5.0, &[Skill::NoBall]),
                (-2.0, UNRELIABLE),
                (-0.75, &[Skill::Loner]),
            ],
            ..NO_TASTE
        },
    }
}

const fn kicking(role: DeploymentRole) -> Taste {
    match role {
        DeploymentRole::Line => Taste {
            strength: 0.5,
            armour: 0.25,
            skills: &[
                (0.5, &[Skill::Juggernaut, Skill::Leap, Skill::Pogo]),
                (0.25, &[Skill::Frenzy, Skill::Dauntless, Skill::Block]),
            ],
            ..NO_TASTE
        },
        DeploymentRole::Support => Taste {
            pace: 0.25,
            strength: 0.25,
            skills: &[
                (0.5, &[Skill::Block, Skill::Tackle]),
                (0.25, &[Skill::Guard]),
            ],
            ..NO_TASTE
        },
        DeploymentRole::Flank => Taste {
            pace: 0.5,
            agility: 0.25,
            skills: &[(0.5, TACKLERS), (0.25, &[Skill::Block])],
            ..NO_TASTE
        },
        DeploymentRole::Deep => Taste {
            pace: 0.5,
            agility: 0.25,
            skills: &[
                (0.75, TACKLERS),
                (0.25, &[Skill::DivingCatch, Skill::Block]),
                (-1.25, &[Skill::Loner]),
                (-1.25, UNRELIABLE),
            ],
            ..NO_TASTE
        },
    }
}

fn held_of(player: &Player, skills: &[Skill]) -> f64 {
    skills
        .iter()
        .map(|&skill| f64::from(u8::from(player.has(skill))))
        .sum()
}

#[must_use]
pub fn exposure(player: &Player) -> f64 {
    let armour = f64::from(player.stats.av);
    let strength = f64::from(player.stats.st);
    let soft = FULLY_ARMOURED - armour - 1.5 * (strength - 3.0) - held_of(player, STEADYING) / 2.0;
    let premium = f64::from(player_value(player)) / LINEMAN_VALUE - 1.0;
    (premium.max(0.0) * soft.max(0.0)) / 3.0
}

fn taste_for(player: &Player, taste: &Taste) -> f64 {
    let skills = taste.skills.iter().fold(0.0, |sum, (worth, held)| {
        sum + worth * held_of(player, held)
    });
    taste.pace * f64::from(player.stats.ma)
        + taste.strength * f64::from(player.stats.st)
        + taste.agility * (7.0 - f64::from(player.stats.ag))
        + taste.armour * f64::from(player.stats.av)
        + skills
}

#[derive(Clone, Copy)]
pub struct Standing<'a> {
    pub player: &'a Player,
    pub frame: Frame,
    pub kicking: bool,
}

#[must_use]
pub fn standing_worth(standing: Standing, square: Square) -> f64 {
    let Standing {
        player,
        frame,
        kicking,
    } = standing;
    let spot = frame.spot_of(square);
    let is_big = player.stats.st >= BIG_GUY_STRENGTH;
    let per_square_back = (if is_big { BIG_GUY_BACK } else { 0.0 })
        + SLOW_BACK * (AVERAGE_PACE - f64::from(player.stats.ma));
    let worth = f64::from(-spot.back) * per_square_back
        - STRENGTH_PER_LANE_OFF_CENTRE * f64::from(player.stats.st) * f64::from(spot.lane.abs());
    if !kicking {
        let lanes_off_centre = f64::from((spot.lane.abs() - CENTRE_LANE).max(0));
        return worth
            - if is_big {
                BIG_GUY_PER_LANE_OFF_CENTRE * lanes_off_centre
            } else {
                0.0
            };
    }
    let in_reach = (1.0 - f64::from(spot.back) / SHELTERED_DEPTH).max(0.0);
    let kept = worth - KICKING_EXPOSED * exposure(player) * in_reach;
    if frame.wide_zone_of(square).is_none() {
        return kept;
    }
    kept + KICKING_WIDE
        - if spot.is_touchline {
            KICKING_TOUCHLINE
        } else {
            0.0
        }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Slot {
    pub square: Square,
    pub role: Option<DeploymentRole>,
}

#[derive(Clone, Copy)]
pub struct Fitting<'a> {
    pub standing: Standing<'a>,
    pub slot: Slot,
}

#[must_use]
pub fn square_fit(fitting: Fitting) -> f64 {
    let Fitting { standing, slot } = fitting;
    let role = slot.role.unwrap_or(DeploymentRole::Support);
    let taste = if standing.kicking {
        kicking(role)
    } else {
        receiving(role)
    };
    standing_worth(standing, slot.square) + taste_for(standing.player, &taste)
}

#[must_use]
pub fn slot_fit(fitting: Fitting) -> f64 {
    let standing = fitting.standing;
    let sheltered = if standing.kicking {
        KICKING_EXPOSED * exposure(standing.player)
    } else {
        0.0
    };
    square_fit(fitting) + f64::from(player_value(standing.player)) / GOLD_PER_POINT + sheltered
}
