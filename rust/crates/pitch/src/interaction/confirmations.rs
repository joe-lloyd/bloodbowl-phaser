use alloc::{format, rc::Rc, string::String, vec::Vec};
use core::cell::Cell;

use domain::{
    events::{ConfirmationResult, Event, RequestConfirmation},
    rules::{
        move_legs::{ClimbChoice, StepRoll},
        roll_preview::route_roll_name,
        roll_targets::roll_label,
    },
    skills::contexts::{ActivationGate, GateFailure},
    state::player::Player,
};

use crate::{
    show::{Rank, Show},
    tasks::Moment,
};

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub(super) enum Reply {
    Confirm,
    Alternative,
    #[default]
    Cancel,
}

pub(super) struct Confirmations {
    show: Show,
    asked: Cell<u32>,
}

const fn reply_of(result: &ConfirmationResult) -> Reply {
    match (result.confirmed, result.alternative) {
        (true, _) => Reply::Confirm,
        (false, Some(true)) => Reply::Alternative,
        (false, Some(false) | None) => Reply::Cancel,
    }
}

impl Confirmations {
    pub(super) fn new(show: &Show) -> Self {
        Self {
            show: show.clone(),
            asked: Cell::default(),
        }
    }

    pub(super) async fn choose(&self, prefix: &str, request: RequestConfirmation) -> Reply {
        let place = self.asked.get().wrapping_add(1);
        self.asked.set(place);
        let action_id = format!("{prefix}-{place}");
        let (answered, reply) = (Moment::new(), Rc::<Cell<Reply>>::default());
        let (heard, given, wanted) = (answered.clone(), Rc::clone(&reply), action_id.clone());
        let listening = self.show.listen_while(Rank::Gameplay, move |event| {
            if let Event::ConfirmationResult(result) = event
                && result.action_id == wanted
            {
                given.set(reply_of(result));
                heard.fire();
            }
        });
        self.show
            .tell(&Event::RequestConfirmation(RequestConfirmation {
                action_id,
                ..request
            }));
        answered.await;
        drop(listening);
        reply.get()
    }
}

pub(super) const fn gate_failure_text(failure: GateFailure) -> &'static str {
    match failure {
        GateFailure::Distracted => "On a fail they are Distracted and the activation ends.",
        GateFailure::EndActivation => "On a fail the activation ends.",
        GateFailure::Rooted => "On a fail they are Rooted and cannot leave their square.",
        GateFailure::LashOut => {
            "On a fail they lash out at a Standing team-mate next to them. With none beside them, the activation ends."
        }
        GateFailure::SquigRage => {
            "On a fail they Block an adjacent opponent, lash out at a team-mate, or become Distracted."
        }
        GateFailure::Bloodlust => {
            "On a fail they may switch to a Move, and must bite a Thrall before the activation ends."
        }
    }
}

pub(super) fn gate_need(gate: &ActivationGate) -> i32 {
    (gate.target - gate.modifier).max(2)
}

fn question(player: &Player, (title, message): (String, String)) -> RequestConfirmation {
    RequestConfirmation {
        action_id: String::new(),
        title,
        message,
        confirm_label: None,
        cancel_label: None,
        alternative_label: None,
        risky: None,
        chooser: Some(player.team),
        step: None,
    }
}

pub(super) fn gate_request(player: &Player, gates: &[ActivationGate]) -> RequestConfirmation {
    let line = |gate: &ActivationGate| {
        let label = roll_label(gate.skill.word(), gate_need(gate));
        format!("{label}. {}", gate_failure_text(gate.on_fail))
    };
    let last = String::from("Once rolled, the action cannot be changed.");
    let lines: Vec<String> = gates.iter().map(line).chain([last]).collect();
    let title = format!("{} must roll first", player.name());
    RequestConfirmation {
        confirm_label: Some("Roll".into()),
        cancel_label: Some("Cancel".into()),
        risky: Some(true),
        ..question(player, (title, lines.join("\n")))
    }
}

fn rolls_text(rolls: &[StepRoll]) -> String {
    let label = |roll: &StepRoll| roll_label(route_roll_name(roll.kind), roll.target);
    let labels: Vec<String> = rolls.iter().map(label).collect();
    labels.join(", then ")
}

pub(super) fn climb_request(player: &Player, climb: &ClimbChoice) -> RequestConfirmation {
    let safe = if climb.safe.is_empty() {
        String::from("no roll")
    } else {
        format!("then {}", rolls_text(&climb.safe))
    };
    let reckless = rolls_text(&climb.reckless);
    let message = format!(
        "Climb Safely: 2 more squares of Movement, {safe}.\nGo Recklessly: {reckless}. A fall is a turnover."
    );
    let title = format!("{}: Barricade", player.name());
    RequestConfirmation {
        confirm_label: Some("Climb Safely".into()),
        alternative_label: Some("Go Recklessly!".into()),
        cancel_label: Some("Stop here".into()),
        risky: Some(false),
        ..question(player, (title, message))
    }
}
