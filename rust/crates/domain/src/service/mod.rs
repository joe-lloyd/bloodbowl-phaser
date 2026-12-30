pub mod activation;
pub mod answers;
pub mod ball_actions;
pub mod block_actions;
pub mod decision_answers;
pub mod declare_action;
pub mod dispatch;
pub mod drive_lifecycle;
pub mod inducements;
pub mod match_flow;
pub mod match_start;
pub mod move_actions;
pub mod observe;
pub mod opening;
pub mod pending_decisions;
pub mod potion_wiring;
pub mod rush;
pub mod scoreboard;
pub mod sewer_pits;
pub mod special_actions;
pub mod turn_hooks;

use crate::{
    events::{Event, PhaseChanged},
    game::{Calls, Flow, Match},
    managers::{ball_manager, player_action_manager, turn_manager},
    state::words::{Phase, SubPhase},
};

fn hear(m: &mut Match, event: &Event) -> Flow {
    observe::observe(m, event)?;
    pending_decisions::surface_decision(m, event);
    Ok(())
}

fn change_phase(m: &mut Match, phase: Phase, sub_phase: Option<SubPhase>) -> Flow {
    m.emit(Event::PhaseChanged(PhaseChanged {
        phase,
        sub_phase,
        active_team: None,
    }))
}

pub static CALLS: Calls = Calls {
    observe: hear,
    trigger_turnover: activation::trigger_turnover,
    finish_activation: activation::finish_activation,
    finish_block_activation: activation::finish_block_activation,
    finish_stab_activation: activation::finish_stab_activation,
    commit_action: player_action_manager::commit_action,
    end_turn: activation::end_turn,
    start_turn: turn_manager::start_turn,
    start_setup: match_start::start_setup,
    start_kickoff: drive_lifecycle::start_kickoff,
    place_ball: ball_actions::place_and_show_ball,
    throw_in_ball: ball_manager::throw_in,
    check_for_touchdown: drive_lifecycle::check_for_touchdown,
    add_touchdown: drive_lifecycle::add_touchdown,
    kickoff_bounce_touchback: ball_manager::kickoff_bounce_touchback,
    change_phase,
    half_over: match_flow::half_over,
    end_drive: match_flow::end_drive,
    reset_drive_state: drive_lifecycle::reset_drive_state,
    roll_ko_recovery: drive_lifecycle::roll_ko_recovery,
    follow_up_push: block_actions::follow_up_push,
    charge_blitz_block_square: block_actions::charge_blitz_block_square,
    force_block: block_actions::force_block,
    ball_and_chain_collision: special_actions::ball_and_chain_collision,
    resolve_block: block_actions::resolve_block,
    seat_set_up: match_flow::seat_set_up,
};
