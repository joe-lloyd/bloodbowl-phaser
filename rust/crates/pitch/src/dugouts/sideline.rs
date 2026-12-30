use alloc::{rc::Rc, vec::Vec};
use core::cell::Cell;

use domain::{
    events::{Event, RefereeCall},
    ids::{PlayerId, TeamId},
};

use super::dugout::{Dugout, Surroundings};
use crate::{
    ground::Scenery,
    players::{Boxes, Leaving, Players, placing_team},
    show::{Show, on},
};

pub struct Dugouts {
    show: Show,
    dugouts: Vec<Rc<Dugout>>,
    placing: Cell<Option<TeamId>>,
}

impl Dugouts {
    pub fn install(show: &Show, scenery: &Scenery, players: &Rc<Players>) {
        let game = show.live();
        let seated = game.teams.iter().zip(scenery.benches());
        let dugouts = seated.map(|(team, bench)| {
            Dugout::new(
                team.id,
                Surroundings {
                    show: show.clone(),
                    cast: Rc::clone(players.cast()),
                    crew_room: Rc::clone(scenery.crew_room()),
                    bench: bench.clone(),
                },
            )
        });
        let dugouts = Rc::new(Self {
            show: show.clone(),
            dugouts: dugouts.collect(),
            placing: Cell::default(),
        });
        let boxes: Rc<dyn Boxes> = Rc::<Self>::clone(&dugouts);
        players.set_boxes(&boxes);
        let this = Rc::clone(&dugouts);
        on!(show, Dugouts, Event::CameraShowTeam(shown) => this.celebrate(shown.team));
        let this = Rc::clone(&dugouts);
        on!(
            show,
            Phases,
            Event::PhaseChanged(_) | Event::GameStateRestored(_) => this.follow_placement()
        );
        let this = dugouts;
        on!(show, Callouts, Event::RefereeCall(RefereeCall::Outcome(call)) => {
            this.show.acknowledge(&call.presentation_id);
        });
    }

    fn dugout_of(&self, team: TeamId) -> Option<&Rc<Dugout>> {
        self.dugouts.iter().find(|dugout| dugout.team() == team)
    }

    fn celebrate(&self, team: TeamId) {
        if let Some(dugout) = self.dugout_of(team) {
            self.show.stage().spawn(dugout.animate_celebration());
        }
    }

    fn follow_placement(&self) {
        let team = placing_team(&self.show);
        let before = self.placing.replace(team);
        if before != team
            && let Some(dugout) = before.and_then(|team| self.dugout_of(team))
        {
            dugout.close_placement();
        }
        if let Some(dugout) = team.and_then(|team| self.dugout_of(team)) {
            dugout.open_placement();
        }
    }
}

impl Boxes for Dugouts {
    fn refresh(&self) {
        for dugout in &self.dugouts {
            dugout.refresh();
        }
        if self.placing.get().is_some() {
            self.follow_placement();
        }
    }

    fn arrive_from(&self, player: PlayerId, leaving: Leaving) {
        let game = self.show.seen();
        let Some(player) = game.find(player) else {
            return;
        };
        if let Some(dugout) = self.dugout_of(player.team) {
            dugout.arrive_from(player, leaving);
        }
    }
}
