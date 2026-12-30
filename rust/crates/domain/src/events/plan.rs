use alloc::{string::String, vec::Vec};

use crate::{
    json::Json,
    skill::Skill,
    square::Square,
    wire::{Names, Read, Wire, record, wire_words},
    words::words,
};

words!(FinishPick {
    Plain = "plain", HailMary = "hailMary", North = "north", East = "east", South = "south", West = "west",
});

words!(RouteRollKind {
    Dodge = "dodge", Jump = "jump", Rush = "rush", Barricade = "barricade", Pickup = "pickup",
    SecureBall = "secureBall",
});

words!(PlanRollKind {
    Dodge = "dodge", Jump = "jump", Rush = "rush", Barricade = "barricade", Pickup = "pickup",
    SecureBall = "secureBall", Gate = "gate", StandUp = "standUp", Pass = "pass", Catch = "catch", Throw = "throw",
    Armour = "armour",
});

words!(StepId {
    Move = "move", Jump = "jump", StandUp = "standup", Pass = "pass", Punt = "punt", Bomb = "bomb", Swing = "swing",
    Block = "block", Handoff = "handoff", Foul = "foul", MultipleBlock = "multipleBlock", Throw = "throw",
    Target = "target", LeaveBall = "fumblerooski",
});

wire_words!(FinishPick, RouteRollKind, PlanRollKind, StepId);

impl From<RouteRollKind> for PlanRollKind {
    fn from(kind: RouteRollKind) -> Self {
        match kind {
            RouteRollKind::Dodge => Self::Dodge,
            RouteRollKind::Jump => Self::Jump,
            RouteRollKind::Rush => Self::Rush,
            RouteRollKind::Barricade => Self::Barricade,
            RouteRollKind::Pickup => Self::Pickup,
            RouteRollKind::SecureBall => Self::SecureBall,
        }
    }
}

record!(RerollableRoll {
    kind: RouteRollKind = "type", target: i32 = "target", square: Square = "square", reroll: Option<Skill> = "reroll",
});

record!(RoutePreview {
    movement_left: i32 = "movementLeft", risky_steps: i32 = "riskySteps", rolls: Vec<RerollableRoll> = "rolls",
    rerolls: Vec<String> = "rerolls",
});

record!(RollLine { name: String = "name", target: i32 = "target", reroll: Option<Skill> = "reroll" });

#[derive(Clone, Debug, PartialEq)]
pub enum PreviewLine {
    Text(String),
    Roll(RollLine),
}

impl Wire for PreviewLine {
    fn to_json(&self, names: &Names) -> Json {
        match self {
            Self::Text(text) => text.to_json(names),
            Self::Roll(line) => line.to_json(names),
        }
    }

    fn from_json(json: &Json, names: &Names) -> Read<Self> {
        match json.text() {
            Some(text) => Ok(Self::Text(text.into())),
            None => RollLine::from_json(json, names).map(Self::Roll),
        }
    }
}

record!(Anchor {
    x: Json = "x",
    y: Json = "y"
});

record!(TargetRollPreview {
    square: Square = "square", lines: Vec<PreviewLine> = "lines", danger: bool = "danger", anchor: Anchor = "anchor",
});

record!(PlanOption {
    pick: FinishPick = "pick",
    label: String = "label",
    name: String = "name"
});

record!(PlanChoice { label: String = "label", picked: FinishPick = "picked", options: Vec<PlanOption> = "options" });

record!(PlanRoll {
    kind: PlanRollKind = "kind", name: String = "name", target: i32 = "target", reroll: Option<Skill> = "reroll",
});

record!(PlanStage { label: String = "label", rolls: Vec<PlanRoll> = "rolls", notes: Vec<String> = "notes" });

record!(ActionPlan {
    title: String = "title", squares: i32 = "squares", stages: Vec<PlanStage> = "stages",
    rerolls: Vec<String> = "rerolls", blocked: Option<String> = "blocked", choice: Option<PlanChoice> = "choice",
});
