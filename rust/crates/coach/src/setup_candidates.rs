use alloc::vec::Vec;

use domain::{
    commands::{
        Command, ConfirmSetup, FormationPosition, PlacePlayer, RemovePlayer, SetupConcession,
    },
    game::Match,
    ids::TeamId,
    legal::{SetupActions, legal_actions},
    managers::{
        formation_manager::{BuiltInFormation, get_built_in_formations},
        setup_manager::is_available,
    },
    setup::{
        deployment::{Assignment, DeploymentUse, assign_players, seat_formation},
        slot_fit::{Standing, standing_worth},
    },
    square::Square,
    state::{player::Player, setup::SwarmStatus},
    validators::setup_validator::{SetupPlayerLimits, ValidatePlacementArgs, validate_placement},
    variants::Frame,
};

use crate::{
    candidate::{Candidate, CandidateKind, Label},
    tune_setup::{Tuning, tune_setup},
};

fn place(position: &FormationPosition) -> Command {
    Command::PlacePlayer(PlacePlayer {
        player: position.player,
        x: position.x,
        y: position.y,
    })
}

fn remove(position: &FormationPosition) -> Command {
    Command::RemovePlayer(RemovePlayer {
        player: position.player,
    })
}

fn setup_candidate(
    team: TeamId,
    label: Label,
    placements: impl Iterator<Item = Command>,
) -> Candidate {
    let mut commands = placements.chain([Command::ConfirmSetup(ConfirmSetup { team })]);
    let first = commands
        .next()
        .unwrap_or(Command::ConfirmSetup(ConfirmSetup { team }));
    Candidate {
        kind: CandidateKind::Setup,
        command: first,
        more: commands.collect(),
        label,
    }
}

fn eligible(m: &Match, team: TeamId) -> Vec<&Player> {
    m.squad(team)
        .filter(|player| is_available(m, player))
        .collect()
}

fn seat_setup_candidates(m: &Match, team: TeamId, placed: &[FormationPosition]) -> Vec<Candidate> {
    let positions = seat_formation(m, team, &eligible(m, team)).unwrap_or_default();
    let commands = placed.iter().map(remove).chain(positions.iter().map(place));
    Vec::from([setup_candidate(team, Label::Formation("Arena"), commands)])
}

struct Swarm<'a> {
    placed: &'a [FormationPosition],
    reserves: Vec<&'a Player>,
    frame: Frame,
    kicking: bool,
    available: i32,
    limits: SetupPlayerLimits,
}

fn swarm_squares(frame: Frame) -> impl Iterator<Item = Square> {
    let (scrimmage, width) = (frame.arm.scrimmage, frame.arm.width);
    (0..=scrimmage).flat_map(move |back| {
        (0..width).map(move |across| frame.square_at(scrimmage - back, across))
    })
}

fn best_square(m: &Match, swarm: &Swarm, (player, held): (&Player, &[Square])) -> Option<Square> {
    let is_legal = |square: &Square| {
        let args = ValidatePlacementArgs {
            candidate: *square,
            current_positions: held,
            frame: swarm.frame,
            available_player_count: swarm.available,
            limits: Some(swarm.limits),
        };
        validate_placement(&m.format, args).valid
    };
    let standing = Standing {
        player,
        frame: swarm.frame,
        kicking: swarm.kicking,
    };
    let worths = swarm_squares(swarm.frame)
        .filter(is_legal)
        .map(|square| (square, standing_worth(standing, square)));
    worths
        .reduce(|best, next| if next.1 > best.1 { next } else { best })
        .map(|(square, _)| square)
}

fn swarm_placements(m: &Match, swarm: &Swarm) -> Vec<FormationPosition> {
    let mut held: Vec<Square> = swarm
        .placed
        .iter()
        .map(|position| Square::of(position.x, position.y))
        .collect();
    let mut added = Vec::new();
    for player in &swarm.reserves {
        if let Some(square) = best_square(m, swarm, (player, &held)) {
            held.push(square);
            added.push(FormationPosition {
                player: player.id,
                x: square.column(),
                y: square.row(),
                role: None,
            });
        }
    }
    added
}

fn swarm_candidate(
    m: &Match,
    setup: &SetupActions,
    (side, swarming): (Side, &SwarmStatus),
) -> Vec<Candidate> {
    let left = usize::try_from(swarming.maximum - swarming.additional).unwrap_or(0);
    let required = setup.status.required;
    let swarm = Swarm {
        placed: &setup.placements,
        reserves: side
            .players
            .into_iter()
            .filter(|player| player.at.is_none())
            .take(left)
            .collect(),
        frame: side.frame,
        kicking: side.kicking,
        available: setup.status.available,
        limits: SetupPlayerLimits {
            minimum: required,
            maximum: required + swarming.maximum,
        },
    };
    let added = swarm_placements(m, &swarm);
    let label = Label::Plain("Add reserve Linemen with Swarming");
    Vec::from([setup_candidate(
        setup.status.team,
        label,
        added.iter().map(place),
    )])
}

struct Side<'a> {
    team: TeamId,
    players: Vec<&'a Player>,
    frame: Frame,
    kicking: bool,
}

fn named_candidate(
    m: &Match,
    side: &Side,
    (formation, placed): (&BuiltInFormation, &[FormationPosition]),
) -> Candidate {
    let Side {
        players,
        frame,
        kicking,
        ..
    } = side;
    let assigned = assign_players(Assignment {
        squares: &formation.positions,
        players,
        frame: *frame,
        kicking: *kicking,
        must_field: players
            .iter()
            .find(|player| player.card.captain)
            .map(|player| player.id),
    });
    let positions = tune_setup(
        &m.format,
        assigned,
        &Tuning {
            players,
            frame: *frame,
            kicking: *kicking,
        },
    );
    let commands = placed.iter().map(remove).chain(positions.iter().map(place));
    setup_candidate(side.team, Label::Formation(formation.name), commands)
}

fn pair_setup_candidates(m: &Match, team: TeamId, setup: Option<&SetupActions>) -> Vec<Candidate> {
    let Ok(frame) = m.frame(team) else {
        return Vec::new();
    };
    let kicking = m
        .setup
        .as_ref()
        .is_some_and(|setup| setup.kicking_team == Some(team));
    let side = Side {
        team,
        players: eligible(m, team),
        frame,
        kicking,
    };
    if let Some((setup, swarming)) =
        setup.and_then(|setup| Some((setup, setup.status.swarming.as_ref()?)))
    {
        return swarm_candidate(m, setup, (side, swarming));
    }
    let placed = setup.map_or_default(|setup| setup.placements.as_slice());
    let other_side = if kicking {
        DeploymentUse::Receive
    } else {
        DeploymentUse::Kick
    };
    get_built_in_formations(m, team)
        .iter()
        .filter(|formation| formation.usage != other_side)
        .map(|formation| named_candidate(m, &side, (formation, placed)))
        .collect()
}

#[must_use]
pub fn setup_candidates(m: &Match, team: TeamId) -> Vec<Candidate> {
    let setup = legal_actions(m).setup;
    if setup
        .as_ref()
        .is_some_and(|setup| setup.can_choose_concession)
    {
        let play_on = Command::SetupConcession(SetupConcession {
            team,
            concede: false,
        });
        let label = Label::Plain("Play on with fewer than three players");
        return Vec::from([Candidate::of(CandidateKind::Setup, play_on, label)]);
    }
    if m.teams.len() == 2 {
        return pair_setup_candidates(m, team, setup.as_ref());
    }
    seat_setup_candidates(
        m,
        team,
        setup
            .as_ref()
            .map_or_default(|setup| setup.placements.as_slice()),
    )
}
