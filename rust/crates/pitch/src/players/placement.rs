use alloc::rc::Rc;

use domain::{
    commands::{Command, PlacePlayer, RemovePlayer},
    events::Event,
    game::Match,
    ids::{PlayerId, TeamId},
    square::Square,
    state::words::{Phase, SubPhase},
    validators::setup_validator::is_in_setup_zone,
};

use super::{
    hit_area::{NO_HIT_AREA, SQUARE_HIT_AREA},
    sprite::PlayerSprite,
    squad::Players,
};
use crate::{
    show::{Outcome, Show, on},
    stage::{Contact, ContactKind},
};

const DRAGGED_DEPTH: f64 = 10_000.0;

pub(super) struct Placement {
    show: Show,
    players: Rc<Players>,
}

#[must_use]
pub fn placing_team(show: &Show) -> Option<TeamId> {
    let game = show.seen();
    let is_placing = game.phase == Phase::Setup
        && matches!(
            game.sub_phase,
            Some(SubPhase::SetupKicking | SubPhase::SetupReceiving)
        );
    let team = game.active_team.filter(|_| is_placing);
    team.filter(|team| show.viewer().coaches(*team))
}

impl Placement {
    pub(super) fn install(players: &Rc<Players>) {
        let show = &players.show;
        let placement = Rc::new(Self {
            show: show.clone(),
            players: Rc::clone(players),
        });
        let this = Rc::clone(&placement);
        show.on_contact(move |contact| this.answer(contact));
        let this = Rc::clone(&placement);
        on!(
            show,
            Phases,
            Event::PhaseChanged(_)
                | Event::PlayerPlaced(_)
                | Event::PlayersSwapped(_)
                | Event::RefreshBoard
                | Event::GameStateRestored(_) => this.apply_pitch_repositioning()
        );
        let this = Rc::clone(&placement);
        on!(show, Phases, Event::PhaseChanged(_) | Event::GameStateRestored(_) => {
            this.mark_setup_zone();
        });
        placement.apply_pitch_repositioning();
        placement.mark_setup_zone();
    }

    fn mark_setup_zone(&self) {
        let pitch = &self.players.pitch;
        let team = placing_team(&self.show);
        let frame = team.and_then(|team| self.show.seen().frame(team).ok());
        match frame {
            Some(frame) => pitch.highlight_setup_zone(frame),
            None => pitch.clear_highlights(),
        }
    }

    fn apply_pitch_repositioning(&self) {
        let (game, team) = (self.show.seen(), placing_team(&self.show));
        for sprite in self.players.sprites() {
            let player = game.find(sprite.id());
            let is_mine = team.is_some() && player.map(|player| player.team) == team;
            sprite.set_hit_area(if is_mine {
                SQUARE_HIT_AREA
            } else {
                NO_HIT_AREA
            });
            if is_mine {
                self.show.stage().set_draggable(sprite.node());
            }
        }
    }

    fn answer(&self, contact: &Contact) {
        let Some(node) = contact.node else {
            let pointer = &contact.pointer;
            let is_hovering = contact.kind == ContactKind::Move && !pointer.is_down;
            if !pointer.is_touch && (is_hovering || contact.kind == ContactKind::Down) {
                self.players.raise_player_at(pointer.world);
            }
            return;
        };
        if let Some(sprite) = self.players.cast.sprite_of(node) {
            self.handle(&sprite, contact.kind);
        }
    }

    fn handle(&self, sprite: &PlayerSprite, kind: ContactKind) {
        match kind {
            ContactKind::Over => self.show.tell(&Event::ShowPlayerInfo(sprite.id())),
            ContactKind::Down if sprite.is_benched() => {
                self.show.tell(&Event::ShowPlayerInfo(sprite.id()));
            }
            ContactKind::Out => self.show.tell(&Event::HidePlayerInfo),
            ContactKind::DragStart => self.show.stage().set_depth(sprite.node(), DRAGGED_DEPTH),
            ContactKind::Drag(to) => sprite.set_position(to),
            ContactKind::DragEnd => self.drop_player(sprite),
            ContactKind::Down
            | ContactKind::Move
            | ContactKind::Up
            | ContactKind::Wheel(_)
            | ContactKind::Leave => {}
        }
    }

    fn drop_player(&self, sprite: &PlayerSprite) {
        let game = self.show.seen();
        let player = sprite.id();
        let square = self.players.pitch.world_to_grid(sprite.position());
        let from = game.find(player).and_then(|player| player.at);
        let command = self.drop_command(&game, (player, square, from));
        let outcome = command
            .filter(|_| from != Some(square))
            .map(|command| self.show.command(&command));
        if !matches!(outcome, Some(Outcome::Done | Outcome::Later)) {
            self.players.refresh_dugouts();
        }
    }

    fn drop_command(
        &self,
        game: &Match,
        (player, square, from): (PlayerId, Square, Option<Square>),
    ) -> Option<Command> {
        let (x, y) = (square.column(), square.row());
        let team = placing_team(&self.show)?;
        let frame = game.frame(team).ok()?;
        if is_in_setup_zone(&game.format, square, frame) {
            return Some(Command::PlacePlayer(PlacePlayer { player, x, y }));
        }
        from.map(|_| Command::RemovePlayer(RemovePlayer { player }))
    }
}
