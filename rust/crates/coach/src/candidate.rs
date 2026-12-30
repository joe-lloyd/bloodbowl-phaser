use alloc::{borrow::ToOwned as _, format, string::String, vec::Vec};

use domain::{
    commands::{Command, SwoopFacing},
    game::Match,
    ids::{PlayerId, TeamId},
    rules::block_replacements::block_replacement_label,
    setup::deployment::setup_label,
    square::Square,
    state::{
        player::Player,
        words::{Action, BlockReplacement, TeamMateMode},
    },
};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum CandidateKind {
    Decision,
    Setup,
    Kickoff,
    Declare,
    Step,
    EndActivation,
    EndTurn,
}

impl CandidateKind {
    #[must_use]
    pub const fn word(self) -> &'static str {
        match self {
            Self::Decision => "decision",
            Self::Setup => "setup",
            Self::Kickoff => "kickoff",
            Self::Declare => "declare",
            Self::Step => "step",
            Self::EndActivation => "end-activation",
            Self::EndTurn => "end-turn",
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Said {
    Acts(&'static str),
    To(&'static str, Square),
    Meets(&'static str, PlayerId),
    MeetsBoth(PlayerId, PlayerId),
    Jumps {
        over: Square,
        to: Square,
    },
    Uses(BlockReplacement, PlayerId),
    Throws {
        mate: PlayerId,
        aim: Square,
        mode: TeamMateMode,
        swoop: Option<SwoopFacing>,
    },
    Declares(Action, Option<TeamId>),
    DeclaresBlitz(BlockReplacement),
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Label {
    Plain(&'static str),
    Text(String),
    Kick(Square),
    Formation(&'static str),
    Player(PlayerId, Said),
    Razzle(PlayerId, Said),
}

#[derive(Clone, Debug, PartialEq)]
pub struct Candidate {
    pub kind: CandidateKind,
    pub command: Command,
    pub more: Vec<Command>,
    pub label: Label,
}

impl Candidate {
    #[must_use]
    pub const fn of(kind: CandidateKind, command: Command, label: Label) -> Self {
        Self {
            kind,
            command,
            more: Vec::new(),
            label,
        }
    }

    #[must_use]
    pub const fn decision(command: Command, label: String) -> Self {
        Self::of(CandidateKind::Decision, command, Label::Text(label))
    }

    pub fn commands(&self) -> impl Iterator<Item = &Command> {
        core::iter::once(&self.command).chain(&self.more)
    }
}

#[must_use]
pub fn square_text(at: Square) -> String {
    format!("({},{})", at.x, at.y)
}

#[must_use]
pub fn describe_player(player: &Player) -> String {
    let place = player
        .at
        .map_or_default(|at| format!(" at {}", square_text(at)));
    format!("{} #{}{place}", player.card.position, player.card.number)
}

#[must_use]
pub fn describe(m: &Match, player: PlayerId) -> String {
    m.find(player).map_or_default(describe_player)
}

fn thrown(m: &Match, said: &Said) -> String {
    let Said::Throws {
        mate,
        aim,
        mode,
        swoop,
    } = said
    else {
        return String::new();
    };
    let verb = match mode {
        TeamMateMode::Kick => "kicks",
        TeamMateMode::Throw => "throws",
    };
    let swoop = swoop.map_or_default(|facing| format!(", swooping {facing}"));
    format!(
        "{verb} {} at {}{swoop}",
        describe(m, *mate),
        square_text(*aim)
    )
}

impl Said {
    fn text(&self, m: &Match) -> String {
        match self {
            Self::Acts(what) => (*what).to_owned(),
            Self::To(what, at) => format!("{what} {}", square_text(*at)),
            Self::Meets(what, other) => format!("{what} {}", describe(m, *other)),
            Self::MeetsBoth(one, other) => {
                format!("blocks {} and {}", describe(m, *one), describe(m, *other))
            }
            Self::Jumps { over, to } => {
                format!("jumps over {} to {}", square_text(*over), square_text(*to))
            }
            Self::Uses(replacement, other) => {
                format!("uses {replacement} on {}", describe(m, *other))
            }
            Self::Throws { .. } => thrown(m, self),
            Self::Declares(action, against) => {
                let team = against
                    .and_then(|team| m.find_team(team))
                    .map(|team| format!(" against {}", team.card.key));
                format!("declares {action}{}", team.unwrap_or_default())
            }
            Self::DeclaresBlitz(replacement) => {
                format!(
                    "declares Blitz (with {})",
                    block_replacement_label(*replacement)
                )
            }
        }
    }
}

impl Label {
    #[must_use]
    pub fn text(&self, m: &Match) -> String {
        match self {
            Self::Plain(text) => (*text).to_owned(),
            Self::Text(text) => text.clone(),
            Self::Kick(at) => format!("Kick to {}", square_text(*at)),
            Self::Formation(name) => setup_label(name),
            Self::Player(player, said) => format!("{} {}", describe(m, *player), said.text(m)),
            Self::Razzle(player, said) => {
                format!(
                    "{} {} with Razzle-Dazzle",
                    describe(m, *player),
                    said.text(m)
                )
            }
        }
    }
}
