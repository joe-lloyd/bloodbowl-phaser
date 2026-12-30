use alloc::{format, string::String, vec::Vec};

use domain::{
    commands::{
        BrawlerRerollBlock, ChooseBiteTarget, ChooseBlockResult, ChooseFollowUp, ChooseFoulAssists,
        ChooseInducement, ChooseInterception, ChoosePushDirection, Command, KeepBlockDice,
        LendAssists, MoveReserve, Nothing, ProRerollBlock, TeamRerollBlock, Touchback,
        UseApothecary, UseReaction, UseReroll, VeteranRerollBlock,
    },
    game::Match,
    ids::{PlayerId, TeamId},
    square::Square,
    state::{
        questions::{
            AssistSide, BitePurpose, BiteQuestion, BlockDicePending, ChoiceKind, ChoiceStage,
            CrossAssistQuestion, FoulAssistsQuestion, InducementQuestion, InterceptionQuestion,
            Pending, RerollQuestion, ReserveMoveQuestion, Spell,
        },
        words::Status,
    },
};

use crate::{
    candidate::{Candidate, describe, describe_player, square_text},
    kickoff_candidates::kickoff_choice_candidates,
};

fn one(command: Command, label: impl Into<String>) -> Candidate {
    Candidate::decision(command, label.into())
}

fn bite_candidates(m: &Match, pending: &BiteQuestion) -> Vec<Candidate> {
    let action = match pending.purpose {
        Some(BitePurpose::SquigBlock) => "Block",
        Some(BitePurpose::SquigKnockDown) => "Knock down",
        None => "Bite",
    };
    let bite = |&player: &PlayerId| {
        let command = Command::ChooseBiteTarget(ChooseBiteTarget {
            player: Some(player),
        });
        one(command, format!("{action} {}", describe(m, player)))
    };
    let decline = match pending.purpose {
        Some(BitePurpose::SquigBlock) => None,
        Some(BitePurpose::SquigKnockDown) => Some("Become Distracted"),
        None => Some("Bite nobody"),
    };
    let decline = decline.map(|label| {
        one(
            Command::ChooseBiteTarget(ChooseBiteTarget { player: None }),
            label,
        )
    });
    pending.targets.iter().map(bite).chain(decline).collect()
}

fn reserve_candidates(m: &Match, pending: &ReserveMoveQuestion) -> Vec<Candidate> {
    let bring = |player: PlayerId, at: Square| {
        let command = Command::MoveReserve(MoveReserve {
            player,
            x: at.column(),
            y: at.row(),
        });
        one(
            command,
            format!("Bring {} on at {}", describe(m, player), square_text(at)),
        )
    };
    let moves = pending
        .players
        .iter()
        .flat_map(|&player| pending.squares.iter().map(move |&at| bring(player, at)));
    moves
        .chain([one(
            Command::KeepReserves(Nothing {}),
            "Keep the rest in reserve",
        )])
        .collect()
}

fn lend(to_attacker: Vec<PlayerId>, to_defender: Vec<PlayerId>) -> Command {
    Command::LendAssists(LendAssists {
        to_attacker,
        to_defender,
    })
}

fn cross_assist_candidates(m: &Match, pending: &CrossAssistQuestion) -> Vec<Candidate> {
    let lends = |player: PlayerId, side: AssistSide| {
        let command = match side {
            AssistSide::Attacker => lend(Vec::from([player]), Vec::new()),
            AssistSide::Defender => lend(Vec::new(), Vec::from([player])),
        };
        one(
            command,
            format!("{} assists the {side}", describe(m, player)),
        )
    };
    let offers = pending.offers.iter();
    let lends = offers.flat_map(|offer| {
        offer
            .sides
            .iter()
            .map(move |&side| lends(offer.player, side))
    });
    lends
        .chain([one(lend(Vec::new(), Vec::new()), "Lend no assist")])
        .collect()
}

fn results(pending: &BlockDicePending) -> Vec<Candidate> {
    if pending.stage == Some(ChoiceStage::AttackerReroll) {
        let keep = Command::KeepBlockDice(KeepBlockDice {
            attacker: pending.attacker,
        });
        return Vec::from([one(keep, "Keep the block dice")]);
    }
    (0..)
        .zip(&pending.options)
        .map(|(index, die)| {
            let command = Command::ChooseBlockResult(ChooseBlockResult { index });
            one(command, format!("Take the {} result", die.label()))
        })
        .collect()
}

fn block_dice_candidates(pending: &BlockDicePending) -> Vec<Candidate> {
    let attacker = pending.attacker;
    let mut out = results(pending);
    if pending.team_reroll == Some(true) {
        let command = Command::TeamRerollBlock(TeamRerollBlock { attacker });
        out.push(one(command, "Spend a team re-roll on the block dice"));
    }
    if pending.pro == Some(true) {
        out.extend((0..).zip(&pending.options).map(|(die_index, die)| {
            let command = Command::ProRerollBlock(ProRerollBlock {
                attacker,
                die_index,
            });
            one(command, format!("Pro re-roll the {} die", die.label()))
        }));
    }
    if pending.brawler == Some(true) {
        let command = Command::BrawlerRerollBlock(BrawlerRerollBlock { attacker });
        out.push(one(command, "Brawler re-roll the Both Down die"));
    }
    if pending.veteran == Some(true) {
        let command = Command::VeteranRerollBlock(VeteranRerollBlock { attacker });
        out.push(one(
            command,
            "Spend the Veteran's re-roll on the block dice",
        ));
    }
    out
}

fn touchback_candidates(m: &Match, team: TeamId) -> Vec<Candidate> {
    m.squad(team)
        .filter(|player| player.at.is_some() && player.is(Status::Active))
        .map(|player| {
            let command = Command::Touchback(Touchback { player: player.id });
            one(
                command,
                format!("Give the ball to {}", describe_player(player)),
            )
        })
        .collect()
}

fn reroll_candidates(pending: &RerollQuestion) -> Vec<Candidate> {
    let kind = pending.roll_kind;
    let accept = pending.sources.iter().map(|&source| {
        let command = Command::UseReroll(UseReroll {
            accept: true,
            source: Some(source),
        });
        one(
            command,
            format!("Re-roll the {kind} with a {source} re-roll"),
        )
    });
    let decline = Command::UseReroll(UseReroll {
        accept: false,
        source: None,
    });
    accept
        .chain([one(decline, format!("Accept the failed {kind}"))])
        .collect()
}

fn interception_candidates(m: &Match, pending: &InterceptionQuestion) -> Vec<Candidate> {
    let attempts = pending.candidates.iter().map(|candidate| {
        let command = Command::ChooseInterception(ChooseInterception {
            player: Some(candidate.player),
        });
        let name = describe(m, candidate.player);
        one(
            command,
            format!(
                "Try to intercept with {name} (modifier {})",
                candidate.modifier
            ),
        )
    });
    let decline = Command::ChooseInterception(ChooseInterception { player: None });
    attempts.chain([one(decline, "Do not intercept")]).collect()
}

fn foul_assist_candidates(pending: &FoulAssistsQuestion) -> Vec<Candidate> {
    let available = pending.available;
    (0..=available)
        .rev()
        .map(|count| {
            let command = Command::ChooseFoulAssists(ChooseFoulAssists { count });
            one(
                command,
                format!("Add {count} of {available} Offensive Assists to the Foul"),
            )
        })
        .collect()
}

const NO_CHOICE: ChooseInducement = ChooseInducement {
    player: None,
    skill: None,
    stat: None,
    spell: None,
    x: None,
    y: None,
};

fn wizard_candidates(m: &Match, pending: &InducementQuestion) -> Vec<Candidate> {
    let keep = one(
        Command::ChooseInducement(NO_CHOICE),
        "Keep the Sports-Wizard for later",
    );
    let players = pending.players.iter().filter_map(|player| m.find(*player));
    let opponents = players.filter(|player| player.team != pending.chooser);
    let spells = opponents
        .filter_map(|player| Some((player, player.at?)))
        .flat_map(|(player, at)| {
            let zap = ChooseInducement {
                spell: Some(Spell::Zap),
                player: Some(player.id),
                ..NO_CHOICE
            };
            let fireball = ChooseInducement {
                spell: Some(Spell::Fireball),
                x: Some(at.column()),
                y: Some(at.row()),
                ..NO_CHOICE
            };
            [
                one(
                    Command::ChooseInducement(zap),
                    format!("Zap! {}", player.name()),
                ),
                one(
                    Command::ChooseInducement(fireball),
                    format!("Fireball at {}", square_text(at)),
                ),
            ]
        });
    [keep].into_iter().chain(spells).collect()
}

struct Extra {
    choice: ChooseInducement,
    says: String,
}

fn extras_of(pending: &InducementQuestion) -> Vec<Extra> {
    if let Some(skills) = &pending.skills {
        let learn = |skill: &String| Extra {
            choice: ChooseInducement {
                skill: Some(skill.clone()),
                ..NO_CHOICE
            },
            says: if skill.is_empty() {
                String::new()
            } else {
                format!(" learns {skill}")
            },
        };
        return skills.iter().map(learn).collect();
    }
    if let Some(stats) = &pending.stats {
        let gain = |stat: &domain::state::words::Stat| Extra {
            choice: ChooseInducement {
                stat: Some(*stat),
                ..NO_CHOICE
            },
            says: format!(" gains +1 {stat}"),
        };
        return stats.iter().map(gain).collect();
    }
    Vec::from([Extra {
        choice: NO_CHOICE,
        says: String::new(),
    }])
}

fn inducement_candidates(m: &Match, pending: &InducementQuestion) -> Vec<Candidate> {
    if pending.kind == ChoiceKind::SportsWizard {
        return wizard_candidates(m, pending);
    }
    let extras = extras_of(pending);
    let choose = |player: PlayerId, extra: &Extra| {
        let command = Command::ChooseInducement(ChooseInducement {
            player: Some(player),
            ..extra.choice.clone()
        });
        one(
            command,
            format!("{}: {}{}", pending.kind, describe(m, player), extra.says),
        )
    };
    let mut out: Vec<Candidate> = pending
        .players
        .iter()
        .flat_map(|&player| extras.iter().map(move |extra| (player, extra)))
        .map(|(player, extra)| choose(player, extra))
        .collect();
    if pending.optional {
        let label = if pending.kind == ChoiceKind::TeamCaptain {
            "Appoint no Team Captain".into()
        } else {
            format!("Keep {} for later", pending.kind)
        };
        out.push(one(Command::ChooseInducement(NO_CHOICE), label));
    }
    out
}

fn yes_or_no(accept: (Command, String), decline: (Command, String)) -> Vec<Candidate> {
    Vec::from([one(accept.0, accept.1), one(decline.0, decline.1)])
}

fn follow_up_candidates() -> Vec<Candidate> {
    let choose = |follow_up| Command::ChooseFollowUp(ChooseFollowUp { follow_up });
    yes_or_no(
        (choose(true), "Follow up".into()),
        (choose(false), "Stay put".into()),
    )
}

fn push_candidates(options: &[Square]) -> Vec<Candidate> {
    let push = |at: &Square| {
        let command = Command::ChoosePushDirection(ChoosePushDirection {
            x: at.column(),
            y: at.row(),
        });
        one(command, format!("Push to {}", square_text(*at)))
    };
    options.iter().map(push).collect()
}

fn reaction_candidates(skill: &str) -> Vec<Candidate> {
    let react = |accept| Command::UseReaction(UseReaction { accept });
    yes_or_no(
        (react(true), format!("Use {skill}")),
        (react(false), format!("Do not use {skill}")),
    )
}

fn apothecary_candidates(m: &Match, player: PlayerId) -> Vec<Candidate> {
    let treat = |accept| Command::UseApothecary(UseApothecary { accept });
    let name = describe(m, player);
    yes_or_no(
        (treat(true), format!("Use the Apothecary on {name}")),
        (treat(false), "Keep the Apothecary".into()),
    )
}

fn side_decision(m: &Match, pending: &Pending) -> Vec<Candidate> {
    match pending {
        Pending::Interception(pending) => interception_candidates(m, pending),
        Pending::Apothecary(pending) => apothecary_candidates(m, pending.player),
        Pending::Inducement(pending) => inducement_candidates(m, pending),
        Pending::FoulAssists(pending) => foul_assist_candidates(pending),
        Pending::ReserveMove(pending) => reserve_candidates(m, pending),
        Pending::CrossAssist(pending) => cross_assist_candidates(m, pending),
        Pending::BlockDice(_)
        | Pending::PushDirection(_)
        | Pending::FollowUp(_)
        | Pending::Touchback(_)
        | Pending::Reroll(_)
        | Pending::Reaction(_)
        | Pending::KickoffEvent(_)
        | Pending::Bite(_) => Vec::new(),
    }
}

#[must_use]
pub fn decision_candidates(m: &Match, pending: &Pending) -> Vec<Candidate> {
    match pending {
        Pending::BlockDice(pending) => block_dice_candidates(pending),
        Pending::PushDirection(pending) => push_candidates(&pending.options),
        Pending::FollowUp(_) => follow_up_candidates(),
        Pending::Touchback(pending) => touchback_candidates(m, pending.team),
        Pending::Reroll(pending) => reroll_candidates(pending),
        Pending::Reaction(pending) => reaction_candidates(&pending.skill),
        Pending::Bite(pending) => bite_candidates(m, pending),
        Pending::KickoffEvent(pending) => kickoff_choice_candidates(m, pending),
        Pending::Interception(_)
        | Pending::Apothecary(_)
        | Pending::Inducement(_)
        | Pending::FoulAssists(_)
        | Pending::ReserveMove(_)
        | Pending::CrossAssist(_) => side_decision(m, pending),
    }
}
