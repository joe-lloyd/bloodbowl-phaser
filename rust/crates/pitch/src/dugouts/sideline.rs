use alloc::{rc::Rc, vec::Vec};
use core::cell::Cell;

use domain::{
    events::{Event, RefereeCall},
    ids::{PlayerId, TeamId},
    state::words::SubPhase,
};

use super::dugout::{Dugout, Surroundings};
use crate::{
    ground::Scenery,
    players::{Boxes, Leaving, Players, placing_team},
    show::{Show, on},
};

pub struct Dugouts {
    show: Show,
    sides: Vec<Rc<Dugout>>,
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
                    players: Rc::downgrade(players),
                    crew_room: Rc::clone(scenery.crew_room()),
                    bench: bench.clone(),
                },
            )
        });
        let dugouts = Rc::new(Self {
            show: show.clone(),
            sides: dugouts.collect(),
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
        self.sides.iter().find(|dugout| dugout.team() == team)
    }

    fn celebrate(&self, team: TeamId) {
        if let Some(dugout) = self.dugout_of(team) {
            self.show.stage().spawn(dugout.animate_celebration());
        }
    }

    fn follow_placement(&self) {
        let team = placing_team(&self.show).or(self.placing.get());
        self.placing.set(team);
        let Some(dugout) = team.and_then(|team| self.dugout_of(team)) else {
            return;
        };
        let is_setting_up = matches!(
            self.show.seen().sub_phase,
            Some(SubPhase::SetupKicking | SubPhase::SetupReceiving)
        );
        if placing_team(&self.show).is_some() {
            dugout.open_placement();
        } else if is_setting_up {
            dugout.dim();
        } else {
            dugout.end_placement();
        }
    }
}

impl Boxes for Dugouts {
    fn refresh(&self) {
        for dugout in &self.sides {
            dugout.refresh();
        }
        if placing_team(&self.show).is_some() {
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
