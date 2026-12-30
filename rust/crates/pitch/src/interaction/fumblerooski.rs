use alloc::{format, vec::Vec};

use domain::{
    commands::{Command, Fumblerooski},
    events::StepId,
    game::Match,
    rules::fumblerooski::ball_drop_squares,
    square::Square,
    state::player::Player,
};

use super::{controller::Interaction, state::Click};
use crate::{ground::Layer, show::Outcome};

const BALL_GOLD: u32 = 0x00f5_c542;

fn drop_squares(game: &Match, carrier: &Player) -> Vec<Square> {
    let is_occupied = |square| game.player_at(square).is_some();
    carrier.at.map_or_else(Vec::new, |from| {
        ball_drop_squares(game, from, is_occupied)
    })
}

impl Interaction {
    pub(super) fn draw_drop_squares(&self, game: &Match, carrier: &Player) {
        self.pitch.clear_layer(Layer::Highlight);
        for square in drop_squares(game, carrier) {
            self.pitch.highlight_square(square, BALL_GOLD);
        }
    }

    pub(super) fn drop_ball_at(&self, click: Click) {
        let game = self.show.live();
        let carrier = self
            .ball_leaver(&game)
            .and_then(|carrier| game.find(carrier));
        let Some(carrier) = carrier else {
            return;
        };
        let is_legal =
            click.player.is_none() && drop_squares(&game, carrier).contains(&click.square);
        let command = Command::Fumblerooski(Fumblerooski {
            player: carrier.id,
            x: click.square.column(),
            y: click.square.row(),
        });
        let is_dropped = is_legal
            && matches!(
                self.show.command(&command),
                Outcome::Done | Outcome::Later
            );
        if !is_dropped {
            return self.notify(format!(
                "Pick a gold square next to {} to leave the ball.",
                carrier.name()
            ));
        }
        self.pitch.clear_layer(Layer::Highlight);
        self.step.set(Some(StepId::Move));
        self.show_steps();
        self.refresh_player_visualization(carrier.id);
    }
}
