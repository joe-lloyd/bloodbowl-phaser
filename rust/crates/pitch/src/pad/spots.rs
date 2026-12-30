use alloc::vec::Vec;

use domain::{
    game::Match,
    ids::{PlayerId, TeamId},
    kickoff::kickoff_turn::is_turn_running,
    rules::{decision_owner::decision_owner, pitch_squares::is_on_pitch},
    square::Square,
    state::words::{Phase, Status},
    validators::setup_validator::is_in_setup_zone,
};

use super::{
    state::{Pad, Spot},
    stops::{Heading, next_square, next_stop},
};
use crate::{
    ground::BenchBox,
    iso::{grid_point_to_pixel, grid_to_pixel},
    maths::hypot,
    players::placing_team,
    stage::Point,
};

impl Spot {
    pub(super) fn at(self) -> Point {
        match self {
            Self::Square(square) => grid_to_pixel(square),
            Self::Bench(_, _, point) | Self::Crew(_, _, point) => point,
        }
    }

    pub(super) const fn area(self) -> Option<TeamId> {
        match self {
            Self::Square(_) => None,
            Self::Bench(team, ..) | Self::Crew(team, ..) => Some(team),
        }
    }

    pub(super) fn player(self, game: &Match) -> Option<PlayerId> {
        match self {
            Self::Square(square) => game.player_at(square).map(|p| p.id),
            Self::Bench(_, player, _) => player,
            Self::Crew(..) => None,
        }
    }
}

fn acting(game: &Match) -> Option<TeamId> {
    if let Some(pending) = &game.pending {
        return decision_owner(game, pending);
    }
    if game.phase == Phase::Kickoff && game.kick.is_none() {
        return crate::interaction::kicking_team(game);
    }
    game.active_team
}

fn ready(game: &Match) -> Vec<Spot> {
    let Some(team) = acting(game) else {
        return Vec::new();
    };
    let running = is_turn_running(game);
    let mut placed = Vec::new();
    let mut able = Vec::new();
    for player in game.squad(team) {
        let Some(at) = player.at else { continue };
        placed.push(at);
        let done = running && game.turn.activated.contains(&player.id);
        if !done && (player.is(Status::Active) || player.is(Status::Prone)) {
            able.push(at);
        }
    }
    let mut squares = if able.is_empty() { placed } else { able };
    squares.sort_by_key(|s| (s.column() - s.row(), s.x));
    squares.into_iter().map(Spot::Square).collect()
}

fn closest(spots: impl Iterator<Item = Spot>, target: Point) -> Option<Spot> {
    let distance = |spot: &Spot| hypot(spot.at().x - target.x, spot.at().y - target.y);
    spots.min_by(|a, b| distance(a).total_cmp(&distance(b)))
}

fn centre_of(spots: &[Spot]) -> Option<Point> {
    let count = f64::from(u32::try_from(spots.len()).ok()?);
    if spots.is_empty() {
        return None;
    }
    let x = spots.iter().map(|spot| spot.at().x).sum::<f64>();
    let y = spots.iter().map(|spot| spot.at().y).sum::<f64>();
    Some(Point::new(x / count, y / count))
}

fn cycle(spots: &[Spot], spot: Spot, by: i32) -> Option<Spot> {
    let here = spots.iter().position(|&s| s == spot);
    if by < 0 {
        return here
            .and_then(|i| i.checked_sub(1))
            .and_then(|i| spots.get(i))
            .or_else(|| spots.last())
            .copied();
    }
    here.and_then(|i| spots.get(i + 1))
        .or_else(|| spots.first())
        .copied()
}

impl Pad {
    pub(super) fn start(&self) -> Spot {
        let game = self.table.show.live();
        let selected = self.table.interaction.selected_player();
        if let Some(at) = selected.and_then(|id| game.find(id)?.at) {
            return Spot::Square(at);
        }
        let players = ready(&game);
        if let Some(spot) = centre_of(&players).and_then(|at| closest(players.into_iter(), at)) {
            return spot;
        }
        let mine = acting(&game);
        self.benches(&game)
            .into_iter()
            .find(|s| s.area() == mine && s.player(&game).is_some())
            .unwrap_or_else(|| self.middle(&game))
    }

    fn middle(&self, game: &Match) -> Spot {
        let layout = game.format.layout;
        let origin = Square::new(layout.cols / 2, layout.rows / 2);
        let centre = Spot::Square(origin);
        let Some(frame) = placing_team(&self.table.show).and_then(|team| game.frame(team).ok())
        else {
            return centre;
        };
        let zone = layout
            .squares()
            .filter(|&s| is_in_setup_zone(&game.format, s, frame));
        let distance = |s: &Square| {
            let d = s.minus(origin);
            hypot(f64::from(d.x), f64::from(d.y))
        };
        zone.min_by(|a, b| distance(a).total_cmp(&distance(b)))
            .map_or(centre, Spot::Square)
    }

    fn empty_seat(&self, team: TeamId, places: &[Spot]) -> Option<Point> {
        let bench = self.table.scenery.benches().get(team.place())?;
        let reserves = bench.seats(BenchBox::Reserves);
        let mut seats = reserves.map(|pos| grid_point_to_pixel(pos.x, pos.y));
        seats.find(|point| !places.iter().any(|spot| spot.at() == *point))
    }

    fn benched_players(&self, game: &Match, team: TeamId) -> Vec<Spot> {
        let mut places = Vec::new();
        let carried = self.carried.get().map(|c| c.player);
        for player in game.squad(team).filter(|p| Some(p.id) != carried) {
            if let Some(sprite) = self.table.players.on_board(player.id)
                && sprite.is_benched()
            {
                places.push(Spot::Bench(team, Some(player.id), sprite.position()));
            }
        }
        places
    }

    fn benches(&self, game: &Match) -> Vec<Spot> {
        let mut places = Vec::new();
        let mine = acting(game);
        let carried = self.carried.get().map(|c| c.player);
        for team in game.team_ids() {
            let start = places.len();
            places.extend(self.benched_players(game, team));
            let needs_seat = places.len() == start || (carried.is_some() && mine == Some(team));
            if needs_seat && let Some(at) = self.empty_seat(team, &places) {
                places.insert(start, Spot::Bench(team, None, at));
            }
            if carried.is_none() {
                let stage = self.table.show.stage();
                let staff = self.table.scenery.crew_of(team);
                places.extend(staff.map(|node| Spot::Crew(team, node, stage.position(node))));
            }
        }
        places.sort_by_key(|spot| spot.area() != mine);
        places
    }

    pub(super) fn beside(&self, spot: Spot, heading: Heading) -> Option<Spot> {
        let game = self.table.show.live();
        let hands = &self.table.interaction;
        let reaches = |s| {
            is_on_pitch(&game.format, s)
                || hands.passes_at_wall(s)
                || (hands.is_pushing() && self.table.pitch.is_crowd_square(s))
        };
        if let Spot::Square(at) = spot
            && let Some(to) = next_square(at, heading, reaches)
        {
            return Some(Spot::Square(to));
        }
        let mut places = self.benches(&game);
        if spot.area().is_some() {
            let squares = game
                .format
                .layout
                .squares()
                .filter(|&s| is_on_pitch(&game.format, s));
            places.extend(squares.map(Spot::Square));
        }
        next_stop(spot.at(), heading, places.into_iter().map(|s| (s.at(), s)))
    }

    pub(super) fn cycle_player(&self, spot: Spot, by: i32) -> Option<Spot> {
        let game = self.table.show.live();
        let choices = if spot.area().is_some() {
            self.benches(&game)
                .into_iter()
                .filter(|s| s.area() == spot.area())
                .collect()
        } else {
            ready(&game)
        };
        cycle(&choices, spot, by)
    }

    pub(super) fn follow_to_bench(&self, player: PlayerId) {
        let game = self.table.show.seen();
        if let Some(spot) = self
            .benches(&game)
            .into_iter()
            .find(|s| s.player(&game) == Some(player))
        {
            self.go(spot);
        }
    }

    pub(super) fn sideline(&self, spot: Spot) -> Spot {
        let game = self.table.show.live();
        let mut stops = self.benches(&game);
        if self.carried.get().is_some() {
            stops.retain(|s| s.area() == acting(&game));
        }
        let mut areas = stops.into_iter();
        if spot.area().is_some() && !areas.any(|s| s.area() == spot.area()) {
            return self.middle(&game);
        }
        areas
            .find(|s| s.area() != spot.area())
            .or(self.last.get())
            .unwrap_or_else(|| self.middle(&game))
    }
}
