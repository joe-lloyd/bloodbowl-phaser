use alloc::rc::Rc;

use domain::{
    commands::{
        ChoosePushDirection, Command, KickBall, KickoffPlacePlayer, KickoffSelectPlayer,
        PlacePlayer, SelectKicker, Touchback,
    },
    events::{DecisionResolved, Event},
    game::Match,
    ids::{PlayerId, TeamId},
    square::Square,
    state::{questions::Pending, words::Phase},
};

use super::{
    controller::Interaction,
    state::{Click, SELECTED},
};
use crate::{
    iso::pixel_to_grid,
    show::{Outcome, on},
    stage::Point,
};

const PUSHES: u32 = 0x00ff_ff00;
const PUSH: &str = "push-direction";

impl Interaction {
    pub(super) fn listen_to_pushes(self: &Rc<Self>) {
        let show = &self.show;
        let this = Rc::clone(self);
        on!(show, Gameplay, Event::SelectPushDirection(asked) => {
            this.pitch.clear_highlights();
            for square in &asked.valid_directions {
                this.pitch.highlight_crowd_square(*square, PUSHES);
            }
        });
        let this = Rc::clone(self);
        on!(show, Gameplay, Event::DecisionResolved(DecisionResolved { kind, .. }) => {
            if kind == PUSH {
                this.pitch.clear_highlights();
            }
        });
    }

    pub(super) fn answer_pending(&self, pending: &Pending, click: Click) {
        let square = click.square;
        let (x, y) = (square.column(), square.row());
        let answer = match (pending, click.player) {
            (Pending::PushDirection(push), _) if push.options.contains(&square) => {
                Some(Command::ChoosePushDirection(ChoosePushDirection { x, y }))
            }
            (Pending::Touchback(_), Some(player)) => Some(Command::Touchback(Touchback { player })),
            (Pending::KickoffEvent(asked), Some(player)) if !asked.selected.contains(&player) => {
                Some(Command::KickoffSelectPlayer(KickoffSelectPlayer { player }))
            }
            (Pending::KickoffEvent(asked), None) => asked
                .selected
                .first()
                .map(|&player| Command::KickoffPlacePlayer(KickoffPlacePlayer { player, x, y })),
            (_, _) => None,
        };
        if let Some(answer) = answer {
            self.show.command(&answer);
        }
    }

    fn own(
        &self,
        game: &Match,
        (player, team): (Option<PlayerId>, Option<TeamId>),
    ) -> Option<PlayerId> {
        let player = game.find(player?)?;
        let is_mine = Some(player.team) == team && self.show.viewer().coaches(player.team);
        is_mine.then_some(player.id)
    }

    fn choose_one(&self, game: &Match, player: PlayerId) {
        self.leave_chosen();
        self.selected.set(Some(player));
        self.scene.highlight_player(player, SELECTED);
        self.tell_selected(game.find(player));
    }

    pub(crate) fn leave_chosen(&self) {
        if let Some(selected) = self.selected.take() {
            self.scene.unhighlight_player(selected);
            self.tell_selected(None);
        }
    }

    pub fn set_up_at(&self, at: Point, touched: Option<PlayerId>) {
        let game = self.show.live();
        if !self.show.playback().is_caught_up() || game.phase != Phase::Setup {
            return;
        }
        let square = pixel_to_grid(at);
        let there = game.player_at(square).map(|player| player.id);
        if let Some(player) = self.own(&game, (touched.or(there), game.active_team)) {
            return self.choose_one(&game, player);
        }
        if let Some(player) = self.selected.get() {
            self.show.command(&Command::PlacePlayer(PlacePlayer {
                player,
                x: square.column(),
                y: square.row(),
            }));
            self.leave_chosen();
        }
    }

    pub(super) fn click_kickoff(&self, game: &Match, click: Click) {
        let kicking = game.team_ids().find(|team| Some(*team) != game.active_team);
        if let Some(player) = self.own(game, (click.player, kicking)) {
            self.show
                .command(&Command::SelectKicker(SelectKicker { player }));
            return self.choose_one(game, player);
        }
        if let Some(player) = self.selected.get() {
            self.kick(player, click.square);
        }
    }

    fn kick(&self, player: PlayerId, at: Square) {
        let command = Command::KickBall(KickBall {
            player,
            x: at.column(),
            y: at.row(),
        });
        if self.show.command(&command) != Outcome::Later {
            self.leave_chosen();
        }
    }
}
