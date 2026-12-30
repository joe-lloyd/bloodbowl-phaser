use alloc::{format, vec::Vec};

use crate::{
    commands::FormationPosition,
    game::Match,
    ids::{PlayerId, TeamId},
    square::Square,
    state::{
        player::Player,
        setup::{Restriction, SetupTeam, SwarmStatus, SwarmTeam},
        words::{Concession, KeyWord, RestrictionId},
    },
    validators::setup_validator::{
        SetupPlayerLimits, ValidateFrameFormationArgs, validate_frame_formation,
    },
    variants::Frame,
};

const MAY_CONCEDE_AT: i32 = 3;

pub(crate) fn whole(count: usize) -> i32 {
    i32::try_from(count).unwrap_or(i32::MAX)
}

pub(crate) fn swarm_of(m: &Match, team: TeamId) -> Option<&SwarmTeam> {
    m.setup.as_ref()?.swarming.as_ref()?.teams.get(team)
}

fn swarm_reserve_count(swarm: &SwarmTeam, eligible: &[&Player]) -> i32 {
    let is_reserve = |player: &&&Player| {
        !swarm.base_players.contains(&player.id) && player.has_keyword(KeyWord::Lineman)
    };
    whole(eligible.iter().filter(is_reserve).count())
}

pub(crate) fn swarm_player_limits(
    m: &Match,
    team: TeamId,
    eligible: &[&Player],
) -> Option<SetupPlayerLimits> {
    let swarm = swarm_of(m, team)?;
    let minimum = whole(swarm.base_players.len());
    let extra = swarm.roll.min(swarm_reserve_count(swarm, eligible));
    Some(SetupPlayerLimits {
        minimum,
        maximum: minimum.saturating_add(extra),
    })
}

#[must_use]
pub(crate) const fn empty_setup_status(team: TeamId) -> SetupTeam {
    SetupTeam {
        team,
        placed: 0,
        required: 0,
        available: 0,
        restrictions: Vec::new(),
        can_confirm: false,
        concession: Concession::NotOffered,
        swarming: None,
    }
}

pub(crate) fn squares_of(positions: &[FormationPosition]) -> Vec<Square> {
    positions
        .iter()
        .map(|position| Square::of(position.x, position.y))
        .collect()
}

pub(crate) struct TeamSetup<'a> {
    pub(crate) team: TeamId,
    pub(crate) frame: Frame,
    pub(crate) positions: &'a [FormationPosition],
    pub(crate) eligible: &'a [&'a Player],
    pub(crate) captain: Option<&'a Player>,
}

impl TeamSetup<'_> {
    fn has_placed(&self, player: PlayerId) -> bool {
        self.positions
            .iter()
            .any(|position| position.player == player)
    }

    fn captain_restriction(&self) -> Option<Restriction> {
        self.captain.map(|captain| Restriction {
            id: RestrictionId::TeamCaptain,
            satisfied: self.has_placed(captain.id),
            message: "The Team Captain must be set up while they are able to play.".into(),
            summary: Some(format!("Team Captain: {}", captain.name())),
            wide_zones: None,
            satisfiable: true,
        })
    }

    fn swarm_status(&self, swarm: &SwarmTeam) -> SwarmStatus {
        let is_extra =
            |position: &&FormationPosition| !swarm.base_players.contains(&position.player);
        SwarmStatus {
            roll: swarm.roll,
            maximum: swarm.roll.min(swarm_reserve_count(swarm, self.eligible)),
            additional: whole(self.positions.iter().filter(is_extra).count()),
        }
    }
}

fn concession_of(m: &Match, team: TeamId, available: i32) -> Concession {
    let told = m
        .setup
        .as_ref()
        .and_then(|setup| setup.teams.get(team))
        .map(|status| status.concession);
    told.unwrap_or(if available <= MAY_CONCEDE_AT {
        Concession::Pending
    } else {
        Concession::NotOffered
    })
}

fn concession_restriction() -> Restriction {
    Restriction {
        id: RestrictionId::ConcessionDecision,
        satisfied: false,
        message: "Choose whether to concede without penalty or play on.".into(),
        summary: None,
        wide_zones: None,
        satisfiable: true,
    }
}

pub(crate) fn team_setup_status(m: &Match, input: &TeamSetup) -> SetupTeam {
    let TeamSetup {
        team,
        frame,
        positions,
        eligible,
        ..
    } = *input;
    let available = whole(eligible.len());
    let validation = validate_frame_formation(
        &m.format,
        ValidateFrameFormationArgs {
            positions: &squares_of(positions),
            frame,
            available_player_count: available,
            limits: swarm_player_limits(m, team, eligible),
        },
    );
    let concession = concession_of(m, team, available);
    let is_pending = concession == Concession::Pending;
    let mut restrictions = validation.restrictions;
    restrictions.extend(input.captain_restriction());
    restrictions.extend(is_pending.then(concession_restriction));
    let swarm = swarm_of(m, team);
    SetupTeam {
        team,
        placed: whole(positions.len()),
        required: swarm.map_or_else(
            || m.format.rules.setup.max_on_pitch.min(available),
            |swarm| whole(swarm.base_players.len()),
        ),
        available,
        can_confirm: !is_pending
            && restrictions
                .iter()
                .all(|rule| !rule.satisfiable || rule.satisfied),
        restrictions,
        concession,
        swarming: swarm.map(|swarm| input.swarm_status(swarm)),
    }
}
