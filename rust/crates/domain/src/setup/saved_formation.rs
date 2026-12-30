use alloc::{string::String, vec::Vec};

use crate::{
    commands::{DeploymentRole, FormationPosition},
    game::{Flow, Match},
    ids::{PlayerId, TeamId},
    rules::{setup_availability::can_be_set_up, team_captain::team_captain},
    setup::{
        deployment::{Assignment, DEPLOYMENTS, SetupArea, assign_by, settle_squares},
        slot_fit::{Slot, square_fit},
    },
    square::Square,
    state::player::Player,
    validators::setup_validator::on_centre_line,
    variants::{Format, Frame},
    wire::record,
};

record!(SavedSquare {
    player: String = "playerId", position: Option<String> = "positionName" as maybe, x: i32 = "x", y: i32 = "y",
});

record!(SavedFormation { name: String = "name", positions: Vec<SavedSquare> = "positions" });

const DEEP: i32 = 3;
const DEFAULT_DEPTH: i8 = 3;

#[must_use]
pub fn is_built_in(name: &str) -> bool {
    DEPLOYMENTS.iter().any(|deployment| deployment.name == name)
}

#[must_use]
pub fn squares_to_save(m: &Match, team: TeamId) -> Vec<SavedSquare> {
    let saved = |player: &Player| {
        let at = player.at?;
        Some(SavedSquare {
            player: (*player.card.key).into(),
            position: Some((*player.card.position).into()),
            x: at.column(),
            y: at.row(),
        })
    };
    m.squad(team).filter_map(saved).collect()
}

#[must_use]
pub fn default_squares(format: &Format, frame: Frame) -> Vec<Square> {
    let arm = frame.arm;
    let [lower, upper] = arm.wide;
    let (front, mid) = (arm.scrimmage, arm.width / 2);
    let back = front.saturating_sub(DEFAULT_DEPTH).max(0);
    let wanted = [
        (front, mid.saturating_sub(1)),
        (front, arm.centre.min),
        (front, mid.saturating_add(1)),
        (front, mid),
        (back, lower.max),
        (back, upper.min),
        (front.saturating_sub(1), mid),
    ];
    let squares = wanted.map(|(along, across)| frame.square_at(along, across));
    settle_squares(
        SetupArea {
            layout: format.layout,
            frame,
        },
        &squares,
    )
}

impl SavedSquare {
    fn square(&self) -> Square {
        Square::of(self.x, self.y)
    }
}

fn stand(player: PlayerId, square: Square) -> FormationPosition {
    FormationPosition {
        player,
        x: square.column(),
        y: square.row(),
        role: None,
    }
}

fn square_of(position: &FormationPosition) -> Square {
    Square::of(position.x, position.y)
}

fn role_at(frame: Frame, square: Square) -> DeploymentRole {
    let back = frame.spot_of(square).back;
    if frame.wide_zone_of(square).is_some() {
        DeploymentRole::Flank
    } else if back == 0 {
        DeploymentRole::Line
    } else if back >= DEEP {
        DeploymentRole::Deep
    } else {
        DeploymentRole::Support
    }
}

struct Lineup<'a> {
    frame: Frame,
    is_kicking: bool,
    available: Vec<&'a Player>,
    squares: Vec<Square>,
    fewest_on_line: usize,
}

struct Fill<'a> {
    squares: &'a [Square],
    players: &'a [&'a Player],
    must_field: Option<PlayerId>,
}

impl Lineup<'_> {
    fn fit(&self, fill: &Fill) -> Vec<FormationPosition> {
        let slot = |&square: &Square| Slot {
            square,
            role: Some(role_at(self.frame, square)),
        };
        let slots: Vec<Slot> = fill.squares.iter().map(slot).collect();
        let assignment = Assignment {
            squares: &slots,
            players: fill.players,
            frame: self.frame,
            kicking: self.is_kicking,
            must_field: fill.must_field,
        };
        let placed = assign_by(assignment, square_fit).into_iter();
        placed
            .map(|position| FormationPosition {
                role: None,
                ..position
            })
            .collect()
    }

    fn fill_the_line(&self, placed: Vec<FormationPosition>) -> Vec<FormationPosition> {
        let is_on_line = |square: Square| on_centre_line(self.frame, square);
        let (mut on_line, mut behind): (Vec<_>, Vec<_>) = placed
            .into_iter()
            .partition(|position| is_on_line(square_of(position)));
        let is_open = |square: &&Square| {
            is_on_line(**square) && on_line.iter().all(|held| square_of(held) != **square)
        };
        let missing = self.fewest_on_line.saturating_sub(on_line.len());
        let empty: Vec<Square> = self
            .squares
            .iter()
            .filter(is_open)
            .take(missing)
            .copied()
            .collect();
        let may_step_up = |player: &&&Player| behind.iter().any(|held| held.player == player.id);
        let players: Vec<&Player> = self.available.iter().filter(may_step_up).copied().collect();
        let moved = self.fit(&Fill {
            squares: &empty,
            players: &players,
            must_field: None,
        });
        behind.retain(|held| moved.iter().all(|step| step.player != held.player));
        on_line.extend(behind.into_iter().chain(moved));
        on_line
    }
}

fn owner_of(m: &Match, team: TeamId, saved: &SavedSquare) -> Option<PlayerId> {
    if saved.position.is_none() {
        let place: usize = saved.player.parse().ok()?;
        return m.squad_ids(team).get(place).copied();
    }
    m.squad(team)
        .find(|player| *player.card.key == *saved.player)
        .map(|player| player.id)
}

fn take_from<'a>(
    free: &mut Vec<&'a Player>,
    wanted: impl Fn(&Player) -> bool,
) -> Option<&'a Player> {
    let place = free.iter().position(|player| wanted(player))?;
    Some(free.remove(place))
}

pub fn field_saved_formation(
    m: &Match,
    team: TeamId,
    saved: &[SavedSquare],
) -> Flow<Vec<FormationPosition>> {
    let seated = m.team(team)?;
    let available: Vec<&Player> = m
        .squad(team)
        .filter(|player| can_be_set_up(m, player, Some(seated)))
        .collect();
    let captain = team_captain(m, seated).map(|captain| captain.id);
    let mut free = available.clone();
    free.sort_by_key(|player| Some(player.id) != captain);
    let mut placed = Vec::new();
    let mut without_owner = Vec::new();
    for square in saved {
        let owner = owner_of(m, team, square);
        match take_from(&mut free, |player| Some(player.id) == owner) {
            Some(player) => placed.push(stand(player.id, square.square())),
            None => without_owner.push(square),
        }
    }
    let mut open = Vec::new();
    for square in without_owner {
        match take_from(&mut free, |player| {
            square.position.as_deref() == Some(&*player.card.position)
        }) {
            Some(player) => placed.push(stand(player.id, square.square())),
            None => open.push(square.square()),
        }
    }
    let lineup = Lineup {
        frame: m.frame(team)?,
        is_kicking: m
            .setup
            .as_ref()
            .is_some_and(|setup| setup.kicking_team == Some(team)),
        available,
        squares: saved.iter().map(SavedSquare::square).collect(),
        fewest_on_line: usize::try_from(m.format.rules.setup.min_on_line_of_scrimmage).unwrap_or(0),
    };
    let must_field = captain.filter(|captain| free.iter().any(|player| player.id == *captain));
    placed.extend(lineup.fit(&Fill {
        squares: &open,
        players: &free,
        must_field,
    }));
    Ok(lineup.fill_the_line(placed))
}
