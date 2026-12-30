use alloc::vec::Vec;

use crate::{
    game::Match,
    ids::TeamId,
    setup::{
        deployment::{DEPLOYMENTS, Deployment, DeploymentUse, SetupArea, deployment_squares},
        slot_fit::Slot,
    },
    square::Square,
    validators::setup_validator::{ValidateFrameFormationArgs, validate_frame_formation},
};

#[derive(Clone, Debug, PartialEq)]
pub struct BuiltInFormation {
    pub name: &'static str,
    pub usage: DeploymentUse,
    pub positions: Vec<Slot>,
}

fn is_legal(m: &Match, area: SetupArea, slots: &[Slot]) -> bool {
    let positions: Vec<Square> = slots.iter().map(|slot| slot.square).collect();
    let formation = ValidateFrameFormationArgs {
        positions: &positions,
        frame: area.frame,
        available_player_count: i32::try_from(positions.len()).unwrap_or(i32::MAX),
        limits: None,
    };
    validate_frame_formation(&m.format, formation).valid
}

#[must_use]
pub fn get_built_in_formations(m: &Match, team: TeamId) -> Vec<BuiltInFormation> {
    let Ok(frame) = m.frame(team) else {
        return Vec::new();
    };
    let area = SetupArea {
        layout: m.format.layout,
        frame,
    };
    let build = |deployment: &Deployment| BuiltInFormation {
        name: deployment.name,
        usage: deployment.usage,
        positions: deployment_squares(area, deployment),
    };
    DEPLOYMENTS
        .iter()
        .map(build)
        .filter(|formation| is_legal(m, area, &formation.positions))
        .collect()
}
