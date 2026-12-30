use alloc::{rc::Rc, vec::Vec};
use core::{cell::Cell, iter};

use domain::{events::Event, rules::jump::RouteStep};

use crate::{
    board_input::Table,
    ground::{Leave, Tone},
    interaction::InteractionScene as _,
    show::on,
};

fn targets(table: &Table) {
    let show = &table.show;
    let pitch = Rc::clone(&table.pitch);
    on!(show, Board, Event::ShowOtherCoachTarget(target) => {
        let tone = if target.tone == "ball" { Tone::Ball } else { Tone::Attack };
        pitch.mark_other_coach_target(tone, &target.targets);
    });
    let pitch = Rc::clone(&table.pitch);
    let match_view = show.clone();
    on!(show, Board, Event::BlockResultChosen(result) => {
        let seen = match_view.seen();
        if let Some(at) = seen.find(result.defender).and_then(|player| player.at) {
            pitch.clear_other_coach_target_at(at);
        }
    });
    let pitch = Rc::clone(&table.pitch);
    on!(show, Board, Event::ActionResolved(_) | Event::ResumeBlitzMove(_)
        | Event::TurnStarted(_) | Event::GameStateRestored(_) => {
        pitch.clear_other_coach_target(Leave::Faded);
    });
    let pitch = Rc::clone(&table.pitch);
    on!(show, Board, Event::RemoteSelectionChanged(selection) => {
        if selection.player.is_none() {
            pitch.clear_other_coach_target(Leave::Faded);
        }
    });
}

pub(super) fn listen(table: &Table) {
    targets(table);
    let show = &table.show;
    let drawn = Rc::new(Cell::new(0_u32));
    let serial = Rc::clone(&drawn);
    let pitch = Rc::clone(&table.pitch);
    on!(show, Board, Event::ShowOtherCoachMove(walk) => {
        serial.set(serial.get().wrapping_add(1));
        pitch.clear_other_coach_target(Leave::Faded);
        let squares = iter::once(walk.from).chain(walk.path.iter().copied());
        let path: Vec<_> = squares.map(RouteStep::to).collect();
        pitch.draw_movement_path(&path, &[], walk.ma);
    });
    let board = table.clone();
    on!(show, Board, Event::OtherCoachMoveResolved(end) => {
        let (serial, expected) = (Rc::clone(&drawn), drawn.get());
        let pitch = Rc::clone(&board.pitch);
        let settled = board.players.player_settled(end.player);
        board.show.stage().spawn(async move {
            settled.await;
            if serial.get() == expected {
                pitch.clear_path();
            }
        });
    });
}
