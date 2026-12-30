use alloc::vec::Vec;

use crate::{
    game::{Flow, Match, fault},
    ids::{PlayerId, TeamId},
    square::Square,
    state::{moves::Rotation, player::Player, team::Team, turn::Active},
    variants::Frame,
};

impl Match {
    #[must_use]
    pub fn find(&self, player: PlayerId) -> Option<&Player> {
        self.players.get(player.place())
    }

    pub fn player(&self, player: PlayerId) -> Flow<&Player> {
        self.find(player)
            .map_or_else(|| fault("no such player sits at this match"), Ok)
    }

    pub fn player_mut(&mut self, player: PlayerId) -> Flow<&mut Player> {
        self.players
            .get_mut(player.place())
            .map_or_else(|| fault("no such player sits at this match"), Ok)
    }

    #[must_use]
    pub fn find_team(&self, team: TeamId) -> Option<&Team> {
        self.teams.get(team.place())
    }

    pub fn team(&self, team: TeamId) -> Flow<&Team> {
        self.find_team(team)
            .map_or_else(|| fault("no such team sits at this match"), Ok)
    }

    pub fn team_mut(&mut self, team: TeamId) -> Flow<&mut Team> {
        self.teams
            .get_mut(team.place())
            .map_or_else(|| fault("no such team sits at this match"), Ok)
    }

    pub fn frame(&self, team: TeamId) -> Flow<Frame> {
        self.format
            .layout
            .frames
            .get(team.place())
            .copied()
            .map_or_else(|| fault("no such seat on this pitch"), Ok)
    }

    pub fn team_ids(&self) -> impl Iterator<Item = TeamId> + use<> {
        (0..self.teams.len()).filter_map(TeamId::at)
    }

    pub fn squad(&self, team: TeamId) -> impl Iterator<Item = &Player> {
        self.find_team(team)
            .into_iter()
            .flat_map(|team| &team.players)
            .filter_map(|&player| self.find(player))
    }

    pub fn everyone(&self) -> impl Iterator<Item = &Player> {
        self.team_ids().flat_map(|team| self.squad(team))
    }

    #[must_use]
    pub fn everyone_ids(&self) -> Vec<PlayerId> {
        self.teams
            .iter()
            .flat_map(|team| team.players.iter().copied())
            .collect()
    }

    #[must_use]
    pub fn squad_ids(&self, team: TeamId) -> Vec<PlayerId> {
        self.find_team(team)
            .map_or_default(|team| team.players.clone())
    }

    #[must_use]
    pub fn active_as(&self, player: PlayerId) -> Option<&Active> {
        self.active
            .as_ref()
            .filter(|active| active.player == player)
    }

    #[must_use]
    pub fn player_at(&self, square: Square) -> Option<&Player> {
        self.everyone().find(|player| player.at == Some(square))
    }

    #[must_use]
    pub fn rivals_of(&self, team: TeamId) -> Vec<TeamId> {
        let seats: Vec<TeamId> = self.team_ids().collect();
        let after = seats.iter().filter(|seat| **seat > team);
        after
            .chain(seats.iter().filter(|seat| **seat < team))
            .copied()
            .collect()
    }

    pub fn opponents_of(&self, team: TeamId) -> impl Iterator<Item = &Player> {
        self.rivals_of(team)
            .into_iter()
            .flat_map(|rival| self.squad(rival))
    }

    pub fn teammates_of(&self, player: PlayerId) -> impl Iterator<Item = &Player> {
        let team = self.find(player).map(|player| player.team);
        team.into_iter()
            .flat_map(|team| self.squad(team))
            .filter(move |mate| mate.id != player && mate.at.is_some())
    }

    #[must_use]
    pub fn play_order_after(&self, current: TeamId, rotation: Rotation) -> Vec<TeamId> {
        let mut order = self.rivals_of(current);
        if rotation == Rotation::CounterClockwise {
            order.reverse();
        }
        order.push(current);
        order
    }

    pub fn pair(&self) -> Flow<(TeamId, TeamId)> {
        if self.teams.len() == 2 {
            Ok((TeamId::FIRST, TeamId::SECOND))
        } else {
            fault("Only a two-team match has a home and an away team.")
        }
    }
}
