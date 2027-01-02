use alloc::{rc::Rc, vec::Vec};

use domain::{
    ids::TeamId,
    rules::player_location::{PlayerBox, player_box_of},
};

use super::route::Route;
use crate::{
    dugouts::{SidelineExit, pitch_entry_route, pitch_exit_route},
    ground::{Bench, BenchBox, Entrance, Scenery},
    iso::grid_point_to_pixel,
    maths::hypot,
    show::Show,
    stage::{Node, Point},
};

#[derive(Clone)]
pub(super) struct Quarters {
    show: Show,
    scenery: Rc<Scenery>,
}

fn seat_of(bench: &Bench, place: BenchBox, taken: usize) -> Option<Point> {
    let free = bench.seats(place).nth(taken);
    let seat = free.or_else(|| bench.seats(place).last())?;
    Some(grid_point_to_pixel(seat.x, seat.y))
}

fn nearest_seat(bench: &Bench, to: Point) -> Point {
    let far = |seat: &Point| hypot(seat.x - to.x, (seat.y - to.y) * 2.0);
    let seats = bench.bounds().into_iter();
    seats
        .min_by(|one, other| far(one).total_cmp(&far(other)))
        .unwrap_or(to)
}

impl Quarters {
    pub(super) fn new(show: &Show, scenery: &Rc<Scenery>) -> Self {
        Self {
            show: show.clone(),
            scenery: Rc::clone(scenery),
        }
    }

    fn bench(&self, team: TeamId) -> Option<&Bench> {
        let game = self.show.live();
        let place = game.teams.iter().position(|side| side.id == team)?;
        self.scenery.benches().get(place)
    }

    fn exit(&self, bench: &Bench) -> SidelineExit {
        SidelineExit {
            terrain: self.show.live().format.layout,
            gate_x: bench.gate_x,
        }
    }

    fn entrance(&self, team: TeamId, (bench, near): (&Bench, Point)) -> Entrance {
        self.scenery.entrance(team).unwrap_or_else(|| {
            let seat = nearest_seat(bench, near);
            Entrance {
                tunnel: seat,
                door: seat,
                coach: seat,
            }
        })
    }

    fn run_on(&self, (team, to): (TeamId, Point), start: fn(&Entrance) -> Point) -> Route {
        let Some(bench) = self.bench(team) else {
            return Route::through(Vec::from([to]));
        };
        let entrance = self.entrance(team, (bench, to));
        let onto_pitch = pitch_entry_route(entrance.door, to, &self.exit(bench));
        let route = [start(&entrance)].into_iter().chain(onto_pitch);
        Route::through(route.collect())
    }

    pub(super) fn coach_comes(&self, team: TeamId, to: Point) -> Route {
        self.run_on((team, to), |entrance| entrance.coach)
    }

    pub(super) fn goblin_comes(&self, team: TeamId, to: Point) -> Route {
        self.run_on((team, to), |entrance| entrance.tunnel)
    }

    pub(super) fn referee_comes(&self, to: Point) -> Route {
        let game = self.show.live();
        let ways = game.teams.iter().map(|team| self.goblin_comes(team.id, to));
        let nearest = ways.min_by(|one, other| one.length().total_cmp(&other.length()));
        nearest.unwrap_or_else(|| Route::through(Vec::from([to])))
    }

    pub(super) fn coach_dragged(&self, team: TeamId, from: Point) -> Route {
        let Some(bench) = self.bench(team) else {
            return Route::through(Vec::from([from]));
        };
        let entrance = self.entrance(team, (bench, from));
        let mut way = pitch_exit_route(from, entrance.door, &self.exit(bench));
        way.push(entrance.coach);
        Route::through(way)
    }

    pub(super) fn player_dragged(&self, team: TeamId, from: Point) -> Route {
        let game = self.show.seen();
        let squad = game.squad(team);
        let gone = squad.filter(|player| player_box_of(player) == PlayerBox::SentOff);
        let taken = gone.count();
        let way = self.bench(team).and_then(|bench| {
            let seat = seat_of(bench, BenchBox::SentOff, taken)?;
            Some(pitch_exit_route(from, seat, &self.exit(bench)))
        });
        Route::through(way.unwrap_or_else(|| Vec::from([from])))
    }

    pub(super) fn seated_coach(&self, team: TeamId) -> Option<Node> {
        let has_coach = self.show.live().find_team(team)?.card.coaches > 0;
        self.scenery.crew_of(team).next().filter(|_| has_coach)
    }
}
