use alloc::{boxed::Box, collections::BTreeMap, rc::Rc, vec::Vec};

use domain::{
    events::{Event, PlayerMoved},
    game::Match,
    ids::{PlayerId, TeamId},
};

use super::marker::{Marker, stops_along};
use crate::{
    ground::Pitch,
    playback::Drawing,
    show::{Show, on},
    stage::Node,
};

pub struct Players {
    show: Show,
    pitch: Rc<Pitch>,
    markers: BTreeMap<PlayerId, Marker>,
}

impl Players {
    #[must_use]
    pub fn new(show: &Show, pitch: &Rc<Pitch>) -> Rc<Self> {
        let markers = show
            .live()
            .everyone()
            .map(|player| (player.id, Marker::new(show, player)))
            .collect();
        let players = Rc::new(Self {
            show: show.clone(),
            pitch: Rc::clone(pitch),
            markers,
        });
        players.reconcile();
        players.listen_to_places();
        players.listen_to_deeds();
        let this = Rc::clone(&players);
        show.draws(move || this.drawn());
        players
    }

    fn listen_to_places(self: &Rc<Self>) {
        let show = &self.show;
        let this = Rc::clone(self);
        on!(
            show,
            Board,
            Event::RefreshBoard
                | Event::SyncBoard(_)
                | Event::PhaseChanged(_)
                | Event::PlayerPlaced(_)
                | Event::PlayerRemoved(_)
                | Event::PlayersSwapped(_)
                | Event::GameStateRestored(_) => this.reconcile()
        );
        let this = Rc::clone(self);
        on!(
            show,
            Markers,
            Event::TurnStarted(_)
                | Event::TurnEnded(_)
                | Event::KickoffTurnStarted(_)
                | Event::KickoffTurnEnded(_) => this.reconcile()
        );
    }

    fn listen_to_deeds(self: &Rc<Self>) {
        let show = &self.show;
        let this = Rc::clone(self);
        on!(show, Handlers, Event::PlayerMoved(moved) => this.walk(moved));
        let this = Rc::clone(self);
        on!(show, Handlers, Event::PlayerStatusChanged(player) => this.settle(player.id));
        let this = Rc::clone(self);
        on!(show, Handlers, Event::PlayerKnockedDown(fallen) => this.settle(fallen.player));
        let this = Rc::clone(self);
        on!(show, Handlers, Event::PlayerStoodUp(risen) => this.settle(risen.player));
        let this = Rc::clone(self);
        on!(show, Board, Event::Touchdown(scored) => this.celebrate(scored.team));
        let this = Rc::clone(self);
        on!(show, Callouts, Event::RefereeCall(domain::events::RefereeCall::Outcome(call)) => {
            this.show.acknowledge(&call.presentation_id);
        });
    }

    fn celebrate(&self, team: TeamId) {
        let game = self.show.seen();
        for player in game.squad(team).filter(|player| player.at.is_some()) {
            if let Some(marker) = self.markers.get(&player.id) {
                marker.jump();
            }
        }
    }

    fn walk(self: &Rc<Self>, moved: &PlayerMoved) {
        let Some(marker) = self.markers.get(&moved.player) else {
            return;
        };
        let path = moved.path.as_deref().unwrap_or_default();
        let (this, player) = (Rc::clone(self), moved.player);
        let presentation = moved.presentation_id.clone();
        marker.animate_movement(stops_along(&self.pitch, path, moved.to), move || {
            this.place(&this.show.seen(), player);
            if let Some(id) = presentation {
                this.show.acknowledge(&id);
            }
        });
    }

    fn settle(self: &Rc<Self>, player: PlayerId) {
        let this = Rc::clone(self);
        let dice = self.show.playback().dice();
        let game = self.show.seen();
        if let Some(marker) = self.markers.get(&player) {
            let motion = marker.motion();
            self.show.stage().spawn(async move {
                dice.landed().await;
                motion.await;
                this.place(&game, player);
            });
        }
    }

    fn place(&self, game: &Match, id: PlayerId) {
        let (Some(player), Some(marker)) = (game.find(id), self.markers.get(&id)) else {
            return;
        };
        let bench = || {
            let mut squad = game.squad(player.team);
            let place = squad.position(|mate| mate.id == id).unwrap_or_default();
            self.pitch.bench_spot(player.team, place)
        };
        let at = player
            .at
            .map_or_else(bench, |square| self.pitch.get_pixel_position(square));
        marker.stand_at(at);
        marker.update_status(player);
        let is_mine = self.show.viewer().coaches(player.team);
        marker.show_turn(is_mine && game.active_team == Some(player.team) && player.at.is_some());
    }

    pub fn reconcile(&self) {
        let game = self.show.seen();
        for id in self.markers.keys() {
            self.place(&game, *id);
        }
    }

    pub fn drawn(&self) -> Drawing {
        let motions: Vec<Drawing> = self.markers.values().map(Marker::motion).collect();
        Box::pin(async move {
            for motion in motions {
                motion.await;
            }
        })
    }

    pub fn highlight(&self, lit: Option<PlayerId>) {
        for marker in self.markers.values() {
            marker.highlight(lit == Some(marker.id()));
        }
    }

    #[must_use]
    pub fn player_of(&self, node: Node) -> Option<PlayerId> {
        self.markers
            .values()
            .find(|marker| marker.node == node)
            .map(Marker::id)
    }
}
