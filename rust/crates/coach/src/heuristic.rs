use alloc::vec::Vec;

use domain::{
    commands::{Block, Command, DeclareAction, Move, ThrowBomb, UseReroll},
    game::Match,
    ids::{PlayerId, TeamId},
    managers::movement_shared::movement_used,
    square::Square,
    state::{
        player::Player,
        questions::{BlockDicePending, Pending, RerollSource},
        words::{Action, BlockFace, Status},
    },
};

use crate::{
    board::{Offset, step_from, steps_to_score},
    candidates::{Candidate, CandidateKind, DecisionPoint, Label},
    coach_choice::CoachChoice,
    rng::CoachRng,
};

const MOST_RANK: i32 = 5;
const NOISE: f64 = 0.5;

struct View<'a> {
    m: &'a Match,
    team: TeamId,
    ball: Option<Square>,
    carrier: Option<&'a Player>,
}

#[derive(Clone, Copy)]
struct Placed<'a> {
    player: &'a Player,
    at: Square,
}

const fn block_rank(face: BlockFace) -> i32 {
    match face {
        BlockFace::Pow => 5,
        BlockFace::PowDodge => 4,
        BlockFace::Push => 3,
        BlockFace::BothDown => 1,
        BlockFace::Skull => 0,
    }
}

fn strength_value(
    attacker: &Player,
    defender: &Player,
    [stronger, level, weaker]: [i32; 3],
) -> i32 {
    let difference = attacker.stats.st - defender.stats.st;
    if difference > 0 {
        return stronger;
    }
    if difference == 0 { level } else { weaker }
}

impl<'a> View<'a> {
    fn of(m: &'a Match, team: TeamId) -> Self {
        let ball = m.ball_square(0);
        let carrier = ball.and_then(|ball| {
            m.everyone()
                .find(|player| player.is(Status::Active) && player.at == Some(ball))
        });
        Self {
            m,
            team,
            ball,
            carrier,
        }
    }

    fn placed(&self, player: PlayerId) -> Option<Placed<'a>> {
        let player = self.m.find(player)?;
        Some(Placed {
            player,
            at: player.at?,
        })
    }

    fn is_carrier(&self, player: PlayerId) -> bool {
        self.carrier.is_some_and(|carrier| carrier.id == player)
    }

    fn distance_to_goal(&self, team: TeamId, at: Square) -> i32 {
        self.m
            .frame(team)
            .map_or(0, |frame| steps_to_score(frame, at))
    }

    fn tackle_zones_on(&self, team: TeamId, at: Square) -> i32 {
        let near = |rival: &&Player| {
            rival.is(Status::Active) && rival.at.is_some_and(|there| there.is_beside(at))
        };
        self.m.opponents_of(team).filter(near).map(|_| 1).sum()
    }

    fn move_declaration(&self, Placed { player, at }: Placed) -> i32 {
        if self.is_carrier(player.id) {
            let reach = i32::from(player.stats.ma) + 2;
            return if self.distance_to_goal(player.team, at) <= reach {
                300
            } else {
                100
            };
        }
        let away = self.ball.map_or(0, |ball| at.distance(ball));
        if self.carrier.is_none() && self.ball.is_some() {
            return 80 - away * 5;
        }
        let reposition = 20 - away;
        if player.is(Status::Prone) {
            reposition.max(15)
        } else {
            reposition
        }
    }

    fn blitz_declaration(&self, Placed { player, at }: Placed) -> i32 {
        let reach = i32::from(player.stats.ma) + 2;
        let theirs = self
            .carrier
            .filter(|carrier| carrier.team != self.team)
            .and_then(|carrier| carrier.at);
        if theirs.is_some_and(|carrier_at| at.distance(carrier_at) <= reach) {
            90
        } else {
            10
        }
    }

    fn best_block(&self, Placed { player, at }: Placed) -> i32 {
        let near = |rival: &&Player| {
            rival.is(Status::Active) && rival.at.is_some_and(|there| there.is_beside(at))
        };
        let value = |target: &Player| {
            strength_value(player, target, [60, 30, 5])
                + if self.is_carrier(target.id) { 40 } else { 0 }
        };
        self.m
            .opponents_of(player.team)
            .filter(near)
            .map(value)
            .fold(0, i32::max)
    }

    fn declaration(&self, command: &DeclareAction) -> i32 {
        let Some(placed) = self.placed(command.player) else {
            return 0;
        };
        if command.block_replacement.is_some() {
            return 25;
        }
        let action = command.action;
        if action == Action::Move {
            return self.move_declaration(placed);
        }
        if action == Action::Block {
            return self.best_block(placed);
        }
        if action == Action::Blitz {
            return self.blitz_declaration(placed);
        }
        if matches!(action, Action::Pass | Action::Handoff) {
            return if self.is_carrier(command.player) {
                30
            } else {
                0
            };
        }
        if action == Action::Foul { 8 } else { 3 }
    }

    fn square_value(&self, player: &Player, at: Square) -> i32 {
        let Some(carrier) = self.carrier else {
            return self.ball.map_or(0, |ball| -at.distance(ball) * 10);
        };
        if carrier.id == player.id {
            return -self.distance_to_goal(player.team, at) * 10;
        }
        let Some(carrier_at) = carrier.at else {
            return 0;
        };
        if carrier.team != player.team {
            let is_blitz = self
                .m
                .active
                .as_ref()
                .is_some_and(|active| active.action == Some(Action::Blitz));
            return -at.distance(carrier_at) * if is_blitz { 12 } else { 6 };
        }
        let step = |frame| {
            step_from(
                frame,
                carrier_at,
                Offset {
                    along: 1,
                    across: 0,
                },
            )
        };
        -at.distance(self.m.frame(player.team).map_or(carrier_at, step)) * 4
    }

    fn gain(&self, Placed { player, at }: Placed, to: Square) -> i32 {
        self.square_value(player, to) - self.square_value(player, at)
    }

    fn move_step(&self, command: &Move) -> Option<i32> {
        let placed = self.placed(command.player)?;
        let Placed { player, at } = placed;
        let to = command.path.last().map(|step| Square::of(step.x, step.y))?;
        if self.is_carrier(player.id) && self.distance_to_goal(player.team, to) == 0 {
            return Some(1000);
        }
        let leaving = if self.tackle_zones_on(player.team, at) > 0 {
            15
        } else {
            0
        };
        let has_run = movement_used(self.m, player.id) >= i32::from(player.stats.ma);
        let rushing = if has_run { 20 } else { 0 };
        Some(self.gain(placed, to) - leaving - self.tackle_zones_on(player.team, to) * 3 - rushing)
    }

    fn block_step(&self, command: &Block) -> Option<i32> {
        let attacker = self.placed(command.attacker)?.player;
        let defender = self.placed(command.defender)?.player;
        let bonus = if self.is_carrier(defender.id) { 40 } else { 0 };
        Some(strength_value(attacker, defender, [50, 20, -5]) + bonus)
    }

    fn bomb_step(&self, command: &ThrowBomb) -> i32 {
        let aim = Square::of(command.x, command.y);
        let is_near = |player: &&Player| player.at.is_some_and(|at| at.distance(aim) <= 1);
        let theirs: i32 = self
            .m
            .opponents_of(self.team)
            .filter(is_near)
            .map(|_| 1)
            .sum();
        let ours: i32 = self.m.squad(self.team).filter(is_near).map(|_| 1).sum();
        10 * (theirs - ours)
    }

    fn pass_step(&self, passer: PlayerId, target: Square) -> Option<i32> {
        let Placed { player, at } = self.placed(passer)?;
        let team = player.team;
        let gain = self.distance_to_goal(team, at) - self.distance_to_goal(team, target);
        let mut others = self.m.teammates_of(passer).chain(self.m.opponents_of(team));
        let receiver = others.find(|other| other.at == Some(target));
        let is_safe =
            receiver.is_some_and(|receiver| receiver.team == team && receiver.is(Status::Active));
        let penalty = if is_safe { 0 } else { 200 };
        Some(gain * 8 - self.tackle_zones_on(team, target) * 10 - penalty)
    }

    fn jump_step(&self, player: PlayerId, to: Square) -> Option<i32> {
        Some(self.gain(self.placed(player)?, to) - 25)
    }

    fn step(&self, command: &Command) -> Option<i32> {
        if let Command::Move(step) = command {
            return self.move_step(step);
        }
        if let Command::Block(step) = command {
            return self.block_step(step);
        }
        if let Command::Pass(step) = command {
            return self.pass_step(step.player, Square::of(step.x, step.y));
        }
        if let Command::Handoff(step) = command {
            return self.pass_step(step.player, self.placed(step.target)?.at);
        }
        if let Command::Jump(step) = command {
            return self.jump_step(step.player, Square::of(step.x, step.y));
        }
        if let Command::ThrowBomb(step) = command {
            Some(self.bomb_step(step))
        } else {
            fixed_step(command)
        }
    }

    fn bite(&self, player: PlayerId) -> i32 {
        let targets = if let Some(Pending::Bite(asked)) = &self.m.pending {
            asked.targets.as_slice()
        } else {
            &[]
        };
        let place = |place: usize| i32::try_from(place).unwrap_or(0);
        let count = place(targets.len());
        let order = targets
            .iter()
            .position(|target| *target == player)
            .map_or(0, place);
        (if self.is_carrier(player) {
            1
        } else {
            2 + count
        }) + (count - order)
    }

    fn touchback(&self, player: PlayerId) -> i32 {
        let placed = self.placed(player);
        placed.map_or(0, |Placed { player, at }| {
            -self.tackle_zones_on(player.team, at)
        })
    }

    fn decision(&self, command: &Command) -> f64 {
        if let Command::ChoosePushDirection(push) = command {
            let middle = f64::from(i32::from(self.m.format.layout.rows) - 1) / 2.0;
            return (f64::from(push.y) - middle).abs();
        }
        if let Command::ChooseBiteTarget(bite) = command {
            return f64::from(bite.player.map_or(0, |player| self.bite(player)));
        }
        if let Command::Touchback(given) = command {
            return f64::from(self.touchback(given.player));
        }
        if is_block_offer(command) {
            -1.0
        } else {
            f64::from(offer(command))
        }
    }

    fn score(&self, candidate: &Candidate) -> f64 {
        let command = &candidate.command;
        match candidate.kind {
            CandidateKind::EndTurn => 1.0,
            CandidateKind::EndActivation => 2.0,
            CandidateKind::Setup => {
                if matches!(candidate.label, Label::Formation("Balanced")) {
                    10.0
                } else {
                    5.0
                }
            }
            CandidateKind::Kickoff => kickoff_value(command),
            CandidateKind::Declare => {
                let Command::DeclareAction(declared) = command else {
                    return 0.0;
                };
                f64::from(self.declaration(declared))
            }
            CandidateKind::Step => f64::from(self.step(command).unwrap_or(0)),
            CandidateKind::Decision => self.decision(command),
        }
    }

    fn block_die(&self, command: &Command, pending: &BlockDicePending) -> i32 {
        let does_attacker_choose = self
            .m
            .find(pending.attacker)
            .is_some_and(|attacker| attacker.team == pending.chooser);
        if let Command::ChooseBlockResult(chosen) = command {
            let option = usize::try_from(chosen.index)
                .ok()
                .and_then(|index| pending.options.get(index));
            let rank = |rank| {
                if does_attacker_choose {
                    rank
                } else {
                    MOST_RANK - rank
                }
            };
            return option.map_or(-1, |option| rank(block_rank(option.0)));
        }
        if matches!(command, Command::TeamRerollBlock(_)) {
            let best = pending
                .options
                .iter()
                .map(|option| block_rank(option.0))
                .max();
            return if best.is_none_or(|best| best <= 1) {
                2
            } else {
                -1
            };
        }
        if matches!(command, Command::VeteranRerollBlock(_)) {
            3
        } else {
            -1
        }
    }
}

fn fixed_step(command: &Command) -> Option<i32> {
    if matches!(command, Command::Stab(_) | Command::SpecialAction(_)) {
        return Some(30);
    }
    if matches!(command, Command::Foul(_)) {
        return Some(10);
    }
    matches!(command, Command::StandUp(_)).then_some(15)
}

const fn is_block_offer(command: &Command) -> bool {
    matches!(
        command,
        Command::ChooseBlockResult(_)
            | Command::TeamRerollBlock(_)
            | Command::ProRerollBlock(_)
            | Command::BrawlerRerollBlock(_)
            | Command::VeteranRerollBlock(_)
    )
}

fn reroll_offer(offered: &UseReroll) -> i32 {
    if !offered.accept {
        return 0;
    }
    if offered.source == Some(RerollSource::Skill) {
        3
    } else {
        2
    }
}

fn offer(command: &Command) -> i32 {
    if let Command::UseReroll(offered) = command {
        return reroll_offer(offered);
    }
    if let Command::ChooseFoulAssists(chosen) = command {
        return chosen.count;
    }
    let is_taken = matches!(command, Command::KickoffSkip(_))
        || matches!(command, Command::ChooseFollowUp(answer) if answer.follow_up)
        || matches!(command, Command::UseReaction(answer) if answer.accept)
        || matches!(command, Command::UseApothecary(answer) if answer.accept)
        || matches!(command, Command::ChooseInducement(choice) if choice.player.is_some())
        || matches!(command, Command::ChooseInterception(choice) if choice.player.is_some());
    i32::from(is_taken)
}

fn kickoff_value(command: &Command) -> f64 {
    let Command::KickBall(kick) = command else {
        return 5.0;
    };
    if kick.y == 5 {
        10.0 - f64::from((kick.x - 10).abs()) / 10.0
    } else {
        5.0
    }
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Ranked {
    pub index: usize,
    pub score: f64,
}

const fn does_dazzle(command: &Command) -> bool {
    matches!(
        command,
        Command::DeclareAction(DeclareAction {
            razzle_dazzle: Some(true),
            ..
        })
    )
}

#[must_use]
pub fn rank_candidates(m: &Match, point: &DecisionPoint, rng: &mut CoachRng) -> Vec<Ranked> {
    let view = View::of(m, point.team);
    let dice = if let Some(Pending::BlockDice(pending)) = &m.pending {
        Some(pending)
    } else {
        None
    };
    let score = |candidate: &Candidate| match dice {
        Some(dice) => f64::from(view.block_die(&candidate.command, dice)),
        None => view.score(candidate),
    };
    let open = point
        .candidates
        .iter()
        .enumerate()
        .filter(|(_, candidate)| !does_dazzle(&candidate.command));
    open.map(|(index, candidate)| Ranked {
        index,
        score: score(candidate) + rng.draw() * NOISE,
    })
    .collect()
}

#[must_use]
pub fn heuristic_coach(m: &Match, point: &DecisionPoint, rng: &mut CoachRng) -> CoachChoice {
    let ranked = rank_candidates(m, point, rng).into_iter();
    let best = ranked.reduce(|best, next| if next.score > best.score { next } else { best });
    CoachChoice {
        index: best.map_or(0, |best| best.index),
        ..CoachChoice::default()
    }
}
