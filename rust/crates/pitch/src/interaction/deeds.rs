use alloc::vec::Vec;

use domain::{
    commands::{Command, DeclareAction, Foul, Handoff, KickBall, Move, Pass, PlacePlayer},
    game::Match,
    ids::PlayerId,
    square::Square,
    state::{player::Player, words::Action},
    validators::movement_validator::{FindPathArgs, find_path},
};

#[derive(Clone, Copy)]
pub(super) struct Deed {
    pub(super) player: PlayerId,
    pub(super) at: Square,
}

pub(super) fn declare(player: PlayerId, action: Action) -> Command {
    Command::DeclareAction(DeclareAction {
        player,
        action,
        block_replacement: None,
        razzle_dazzle: None,
        against: None,
        team_mate_mode: None,
    })
}

pub(super) fn place(deed: Deed) -> Command {
    Command::PlacePlayer(PlacePlayer {
        player: deed.player,
        x: deed.at.column(),
        y: deed.at.row(),
    })
}

pub(super) fn kick(deed: Deed) -> Command {
    Command::KickBall(KickBall {
        player: deed.player,
        x: deed.at.column(),
        y: deed.at.row(),
    })
}

pub(super) fn throw(deed: Deed) -> Command {
    Command::Pass(Pass {
        player: deed.player,
        x: deed.at.column(),
        y: deed.at.row(),
        hail_mary: None,
    })
}

pub(super) fn foul(deed: Deed) -> Command {
    Command::Foul(Foul {
        player: deed.player,
        x: deed.at.column(),
        y: deed.at.row(),
    })
}

pub(super) const fn hand_off(player: PlayerId, target: PlayerId) -> Command {
    Command::Handoff(Handoff { player, target })
}

#[must_use]
pub(super) fn path_to(game: &Match, deed: Deed) -> Option<Command> {
    let player = game.find(deed.player)?;
    let opponents: Vec<&Player> = game.opponents_of(player.team).collect();
    let teammates: Vec<&Player> = game.teammates_of(player.id).collect();
    let args = FindPathArgs {
        player,
        target: deed.at,
        opponents: &opponents,
        teammates: &teammates,
        movement_used: game.turn.movement_used.count(player.id),
    };
    let found = find_path(&game.format, args);
    (found.valid && !found.path.is_empty()).then(|| {
        Command::Move(Move {
            player: player.id,
            path: found.path.clone(),
        })
    })
}
