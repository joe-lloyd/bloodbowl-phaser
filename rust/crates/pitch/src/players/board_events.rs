use alloc::rc::Rc;
use core::cell::RefCell;

use domain::{
    events::{Event, NetworkCommandRejected, SyncBoard, TurnStarted},
    ids::PlayerId,
    kickoff::kick_record::kickoff_turn_of,
    state::words::Phase,
};

use super::squad::Players;
use crate::{
    show::{Show, on},
    stage::Node,
};

const DROP_COMMANDS: [&str; 3] = ["place-player", "remove-player", "kickoff-place-player"];

fn refresh_board(players: &Players) {
    for sprite in players.sprites() {
        sprite.set_activated(false);
        sprite.set_team_turn_border(false);
        sprite.reset_orientation();
    }
    players.set_remote_selection(None);
    players.refresh_dugouts();
}

fn sync_board(players: &Players, sync: Option<&SyncBoard>) {
    if players.show.seen().phase == Phase::Setup {
        return players.refresh_dugouts();
    }
    if sync.is_some_and(|sync| sync.positions) {
        players.refresh_dugouts();
    }
    players.sync_player_statuses();
}

fn restore_after(players: &Players, refusal: &NetworkCommandRejected) {
    if DROP_COMMANDS.contains(&refusal.command_type.as_str()) {
        players.refresh_dugouts();
    }
}

fn celebrate(players: &Players, team: domain::ids::TeamId) {
    let game = players.show.seen();
    for player in game.squad(team).filter(|player| player.at.is_some()) {
        if let Some(sprite) = players.sprite(player.id) {
            let stage = players.show.stage();
            stage.spawn_for(sprite.node(), sprite.play_celebrate_animation());
        }
    }
}

fn mark_turn(players: &Players, turn: &TurnStarted) {
    let game = players.show.seen();
    let is_mine = players.show.viewer().coaches(turn.team);
    for sprite in players.sprites() {
        sprite.set_activated(game.turn.activated.contains(&sprite.id()));
        let team = game.find(sprite.id()).map(|player| player.team);
        sprite.set_team_turn_border(is_mine && team == Some(turn.team));
    }
    players.set_remote_selection(None);
}

fn mark_kickoff_turn(players: &Players) {
    let game = players.show.seen();
    let is_mine = |team| players.show.viewer().coaches(team);
    let is_mine = game.turn.team.is_none_or(is_mine);
    let moving = kickoff_turn_of(&game).filter(|_| is_mine);
    for sprite in players.sprites() {
        let id = sprite.id();
        sprite.set_activated(game.turn.activated.contains(&id));
        sprite.set_team_turn_border(moving.is_some_and(|turn| turn.players.contains(&id)));
    }
    players.set_remote_selection(None);
}

struct Speaker {
    show: Show,
    cue: RefCell<Option<Node>>,
}

impl Speaker {
    fn give_word(&self, players: &Players, speaker: Option<PlayerId>) {
        if let Some(cue) = self.cue.take() {
            self.show.stage().destroy(cue);
        }
        let speaker = speaker.and_then(|speaker| players.sprite(speaker));
        self.cue
            .replace(speaker.map(|sprite| sprite.signal_speech()));
    }
}

pub(super) fn listen_to_board(players: &Rc<Players>) {
    let show = &players.show;
    let this = Rc::clone(players);
    on!(show, Board, Event::RefreshBoard => refresh_board(&this));
    let this = Rc::clone(players);
    on!(show, Board, Event::SyncBoard(sync) => sync_board(&this, sync.as_ref()));
    let this = Rc::clone(players);
    on!(show, Board, Event::NetworkCommandRejected(refusal) => restore_after(&this, refusal));
    let this = Rc::clone(players);
    on!(show, Board, Event::Touchdown(scored) => celebrate(&this, scored.team));
    let this = Rc::clone(players);
    on!(show, Board, Event::GameStateRestored(_) => this.reconcile_board());
    let this = Rc::clone(players);
    on!(
        show,
        Phases,
        Event::PhaseChanged(_)
            | Event::PlayerPlaced(_)
            | Event::PlayerRemoved(_)
            | Event::PlayersSwapped(_) => this.refresh_dugouts()
    );
}

pub(super) fn listen_to_turns(players: &Rc<Players>) {
    let show = &players.show;
    let speaker = Speaker {
        show: show.clone(),
        cue: RefCell::default(),
    };
    let this = Rc::clone(players);
    on!(show, Markers, Event::PitchSpeaker(id) => speaker.give_word(&this, *id));
    let this = Rc::clone(players);
    on!(show, Markers, Event::PlayerActivated(id) => {
        if let Some(sprite) = this.sprite(*id) {
            sprite.set_activated(true);
        }
    });
    let this = Rc::clone(players);
    on!(show, Markers, Event::TurnStarted(turn) => mark_turn(&this, turn));
    let this = Rc::clone(players);
    on!(show, Markers, Event::TurnEnded(_) => {
        for sprite in this.sprites() {
            sprite.set_team_turn_border(false);
        }
    });
    let this = Rc::clone(players);
    on!(
        show,
        Markers,
        Event::KickoffTurnStarted(_) | Event::KickoffTurnEnded(_) => mark_kickoff_turn(&this)
    );
    let this = Rc::clone(players);
    on!(show, Markers, Event::RemoteSelectionChanged(change) => {
        this.set_remote_selection(change.player);
    });
}
