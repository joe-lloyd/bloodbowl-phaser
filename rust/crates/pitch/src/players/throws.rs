use core::cell::Cell;

use domain::{
    events::PlayerMoved,
    game::Match,
    ids::PlayerId,
    rules::pitch_squares::{is_on_pitch, obstacle_kind_at},
    square::Square,
    state::{player::Player, words::Status},
    variants::ObstacleKind,
};

const SHORTEST_LOOP: i32 = 2;
const RUSHES: i32 = 2;

#[derive(Default)]
pub(super) struct LastThrown(Cell<Option<PlayerId>>);

impl LastThrown {
    pub(super) fn note(&self, moved: &PlayerMoved) {
        let thrown = moved.thrown == Some(true);
        self.0.set(thrown.then_some(moved.player));
    }

    pub(super) fn is_lost(&self, player: &Player) -> bool {
        let is_up = player.at.is_some() && player.is(Status::Active);
        !is_up && self.0.get() == Some(player.id)
    }

    pub(super) fn forget(&self, player: PlayerId) -> bool {
        let was_thrown = self.0.get() == Some(player);
        if was_thrown {
            self.0.set(None);
        }
        was_thrown
    }
}

fn is_near_goal(game: &Match, player: PlayerId, at: Square) -> bool {
    let Some(player) = game.find(player) else {
        return false;
    };
    let layout = &game.format.layout;
    let Some(frame) = layout.frames.get(player.team.place()) else {
        return false;
    };
    let reach = i32::from(player.stats.ma) + RUSHES;
    let squares = (0..layout.cols).flat_map(|x| (0..layout.rows).map(move |y| Square::new(x, y)));
    squares
        .filter(|&square| frame.scores_at(square))
        .any(|goal| goal.distance(at) <= reach)
}

pub(super) fn can_still_score(game: &Match, moved: &PlayerMoved) -> bool {
    let is_ready = game
        .find(moved.player)
        .is_some_and(|player| player.is(Status::Active))
        && !game.turn.activated.contains(&moved.player);
    is_ready
        && moved.from.distance(moved.to) >= SHORTEST_LOOP
        && is_on_pitch(&game.format, moved.to)
        && is_near_goal(game, moved.player, moved.to)
}

pub(super) fn awaits_landing(game: &Match, moved: &PlayerMoved) -> bool {
    let is_taken = |player: &Player| player.id != moved.player && player.at == Some(moved.to);
    moved.thrown == Some(true)
        && is_on_pitch(&game.format, moved.to)
        && obstacle_kind_at(&game.format, moved.to) != Some(ObstacleKind::SewerPit)
        && !game.players.iter().any(is_taken)
}
