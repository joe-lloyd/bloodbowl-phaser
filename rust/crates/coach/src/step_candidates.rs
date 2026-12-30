use alloc::vec::Vec;

use domain::{
    commands::{
        BallAndChain, Block, Command, EndActivation, Foul, Fumblerooski, Handoff, Jump, Move,
        MoveStep, MultipleBlock, Pass, Punt, SpecialAction, SpecialActionUse, Stab, StandUp,
        SwoopFacing, ThrowBomb, ThrowTeammate,
    },
    controllers::pass_controller::{MeasureRangeArgs, measure_range},
    game::Match,
    kickoff::{ball_conditions::carrier_may_pass, drive_effects::effective_ma},
    managers::{movement_manager::get_available_movements, movement_shared::movement_used},
    rules::{
        action_availability::uses_base_move,
        balls::{ball_of, ball_on_square},
        block_replacements::legal_block_replacement_targets,
        bloodlust::hungry_with_no_thrall,
        handoff::legal_handoff_targets,
        jump::{JUMP_COST, JumpTargetsArgs, jump_targets, may_jump_anything},
        pass_path::path_crosses_off_pitch,
        pass_range::{PassType, range_value},
        pitch_squares::{barricade_between, is_standable_square, is_wall_square},
        throw_teammate::{is_throwable_mate, short_throw_aims, team_mate_modes},
        turn_spend::{BallMovedArgs, Counted, ball_moved, outside_target},
        weather::weather_effects,
    },
    skill::Skill,
    skills::movement::rush_allowance,
    square::Square,
    state::{
        player::Player,
        turn::Active,
        words::{Action, BlockReplacement, ConditionKind, Status},
    },
    validators::jump_reach::MoveReach,
};

use crate::{
    board::neighbours,
    candidate::{Candidate, CandidateKind, Label, Said},
};

const FACINGS: [Square; 4] = [
    Square::new(1, 0),
    Square::new(-1, 0),
    Square::new(0, 1),
    Square::new(0, -1),
];

fn carries(m: &Match, player: &Player, action: Option<Action>) -> bool {
    let Some(ball) = ball_of(m, player) else {
        return false;
    };
    let is_pass = action == Some(Action::Pass);
    if !is_pass && action != Some(Action::Handoff) {
        return true;
    }
    let kind = if is_pass {
        Counted::Pass
    } else {
        Counted::Handoff
    };
    let teammates: Vec<&Player> = m.teammates_of(player.id).collect();
    !ball_moved(
        &m.format,
        BallMovedArgs {
            ledger: &m.turn.spend,
            kind,
            ball,
        },
    ) && !hungry_with_no_thrall(m, player, &teammates)
}

struct Steps<'a> {
    m: &'a Match,
    player: &'a Player,
    at: Square,
    active: &'a Active,
    opponents: Vec<&'a Player>,
    teammates: Vec<&'a Player>,
    adjacent: Vec<&'a Player>,
    is_carrying: bool,
    out: Vec<Candidate>,
}

const fn is_direct_replacement(action: Action) -> bool {
    matches!(
        action,
        Action::Stab | Action::Chainsaw | Action::BreatheFire | Action::Chomp | Action::Vomit
    )
}

const fn stands_still(action: Action) -> bool {
    matches!(
        action,
        Action::Block | Action::MultipleBlock | Action::BallAndChain | Action::ThrowBomb
    )
}

const fn stands_to_act(action: Action) -> bool {
    matches!(
        action,
        Action::Move | Action::Block | Action::Blitz | Action::Gaze
    )
}

const fn special_of(replacement: BlockReplacement) -> Option<SpecialAction> {
    match replacement {
        BlockReplacement::Stab => None,
        BlockReplacement::Chainsaw => Some(SpecialAction::Chainsaw),
        BlockReplacement::BreatheFire => Some(SpecialAction::BreatheFire),
        BlockReplacement::Chomp => Some(SpecialAction::Chomp),
        BlockReplacement::Vomit => Some(SpecialAction::Vomit),
    }
}

impl<'a> Steps<'a> {
    fn new(m: &'a Match, player: &'a Player, active: &'a Active) -> Option<Self> {
        let at = player.at?;
        let opponents: Vec<&Player> = m
            .opponents_of(player.team)
            .filter(|rival| rival.at.is_some())
            .collect();
        let is_near = |rival: &&&Player| rival.at.is_some_and(|there| there.is_beside(at));
        let adjacent = opponents
            .iter()
            .filter(is_near)
            .filter(|rival| !outside_target(Some(active), rival.team));
        Some(Self {
            m,
            player,
            at,
            active,
            adjacent: adjacent.copied().collect(),
            opponents,
            teammates: m.teammates_of(player.id).collect(),
            is_carrying: carries(m, player, active.action),
            out: Vec::new(),
        })
    }

    fn is_doing(&self, action: Action) -> bool {
        self.active.action == Some(action)
    }

    fn is_standing(&self) -> bool {
        self.player.is(Status::Active)
    }

    fn is_replacement_pending(&self) -> bool {
        self.active.block_replacement.is_some() && self.active.block_replacement_used != Some(true)
    }

    fn step(&mut self, command: Command, said: Said) {
        self.out.push(Candidate::of(
            CandidateKind::Step,
            command,
            Label::Player(self.player.id, said),
        ));
    }

    fn punts(&mut self) {
        if !self.is_doing(Action::Punt) || !self.is_carrying {
            return;
        }
        for facing in FACINGS {
            let command = Punt {
                player: self.player.id,
                x: facing.column(),
                y: facing.row(),
            };
            self.step(
                Command::Punt(command),
                Said::To("punts towards", self.at.plus(facing)),
            );
        }
    }

    fn fumblerooskis(&mut self) {
        if !self.is_doing(Action::Move)
            || !self.is_carrying
            || !self.player.has(Skill::Fumblerooski)
        {
            return;
        }
        let m = self.m;
        let is_open = |to: &Square| m.player_at(*to).is_none() && !ball_on_square(m, *to);
        for to in neighbours(&m.format, self.at).filter(is_open) {
            let command = Fumblerooski {
                player: self.player.id,
                x: to.column(),
                y: to.row(),
            };
            self.step(
                Command::Fumblerooski(command),
                Said::To("leaves the ball on", to),
            );
        }
    }

    fn lurches(&mut self) {
        if !self.is_doing(Action::BallAndChain) || !self.is_standing() {
            return;
        }
        for facing in FACINGS {
            let command = BallAndChain {
                player: self.player.id,
                x: facing.column(),
                y: facing.row(),
            };
            self.step(
                Command::BallAndChain(command),
                Said::To("lurches towards", self.at.plus(facing)),
            );
        }
    }

    fn stands_up(&mut self) {
        if self.active.action.is_some_and(stands_to_act) && self.player.is(Status::Prone) {
            self.step(
                Command::StandUp(StandUp {
                    player: self.player.id,
                }),
                Said::Acts("stands up"),
            );
        }
    }

    fn move_to(&mut self, to: Square, reckless: Option<bool>) {
        let path = Vec::from([MoveStep {
            x: to.column(),
            y: to.row(),
            reckless,
        }]);
        let says = if reckless.is_some() {
            "vaults the barricade to"
        } else {
            "steps to"
        };
        self.step(
            Command::Move(Move {
                player: self.player.id,
                path,
            }),
            Said::To(says, to),
        );
    }

    fn moves(&mut self) {
        let m = self.m;
        if self
            .active
            .action
            .is_some_and(|action| stands_still(action) || is_direct_replacement(action))
        {
            return;
        }
        for reached in get_available_movements(m, self.player, MoveReach::Step) {
            let to = reached.square;
            if !to.is_beside(self.at) {
                continue;
            }
            if barricade_between(&m.format, self.at, to) {
                self.move_to(to, Some(true));
            }
            self.move_to(to, None);
        }
    }

    fn can_jump(&self) -> bool {
        let allowance = effective_ma(self.m, self.player) + rush_allowance(self.player);
        self.active.action.is_some_and(uses_base_move)
            && self.is_standing()
            && !self.player.has_condition(ConditionKind::Rooted)
            && !self.player.has_condition(ConditionKind::Chomped)
            && movement_used(self.m, self.player.id) + JUMP_COST <= allowance
    }

    fn jumps(&mut self) {
        if !self.can_jump() {
            return;
        }
        let others = [self.teammates.as_slice(), self.opponents.as_slice()].concat();
        let can_jump_anything = may_jump_anything(self.player);
        let args = JumpTargetsArgs {
            from: self.at,
            others: &others,
            can_jump_anything,
        };
        let format = self.m.format;
        for target in jump_targets(args, |square| is_standable_square(&format, square)) {
            let to = target.dest;
            let command = Jump {
                player: self.player.id,
                x: to.column(),
                y: to.row(),
            };
            self.step(
                Command::Jump(command),
                Said::Jumps {
                    over: target.over,
                    to,
                },
            );
        }
    }

    fn adjacent_standing(&self) -> Vec<&'a Player> {
        self.adjacent
            .iter()
            .copied()
            .filter(|target| target.is(Status::Active))
            .collect()
    }

    fn may_block(&self) -> bool {
        let has_blitzed = self.active.blitz_block_used == Some(true);
        self.is_standing()
            && !self.is_replacement_pending()
            && (self.is_doing(Action::Block) || (self.is_doing(Action::Blitz) && !has_blitzed))
    }

    fn blocks(&mut self) {
        if !self.may_block() {
            return;
        }
        for target in self.adjacent_standing() {
            let command = Block {
                attacker: self.player.id,
                defender: target.id,
            };
            self.step(Command::Block(command), Said::Meets("blocks", target.id));
        }
    }

    fn multiple_blocks(&mut self) {
        if !self.is_doing(Action::MultipleBlock)
            || !self.is_standing()
            || !self.player.has(Skill::MultipleBlock)
        {
            return;
        }
        let mut targets = self.adjacent_standing().into_iter();
        while let Some(first) = targets.next() {
            for second in targets.clone() {
                let (defender1, defender2) = (first.id, second.id);
                let command = MultipleBlock {
                    attacker: self.player.id,
                    defender1,
                    defender2,
                };
                self.step(
                    Command::MultipleBlock(command),
                    Said::MeetsBoth(defender1, defender2),
                );
            }
        }
    }

    fn gazes(&mut self) {
        if !self.is_doing(Action::Gaze)
            || !self.is_standing()
            || !self.player.has(Skill::HypnoticGaze)
        {
            return;
        }
        for target in self.adjacent_standing() {
            let (attacker, defender) = (self.player.id, target.id);
            let command = SpecialActionUse {
                action: SpecialAction::Gaze,
                attacker,
                defender,
            };
            self.step(
                Command::SpecialAction(command),
                Said::Meets("gazes at", defender),
            );
        }
    }

    fn replacements(&mut self) {
        let Some(replacement) = self
            .active
            .block_replacement
            .filter(|_| self.is_replacement_pending())
        else {
            return;
        };
        let active = self.active;
        let declared: Vec<&Player> = self
            .opponents
            .iter()
            .copied()
            .filter(|rival| !outside_target(Some(active), rival.team))
            .collect();
        for target in legal_block_replacement_targets(self.player, &declared, replacement) {
            let (attacker, defender) = (self.player.id, target.id);
            let command = match special_of(replacement) {
                None => Command::Stab(Stab { attacker, defender }),
                Some(action) => Command::SpecialAction(SpecialActionUse {
                    action,
                    attacker,
                    defender,
                }),
            };
            self.step(command, Said::Uses(replacement, defender));
        }
    }

    fn is_pass_square(&self, pass_types: &[PassType], to: Square) -> bool {
        let format = &self.m.format;
        (is_standable_square(format, to) || is_wall_square(format, to))
            && range_value(self.at, to).is_some()
            && pass_types.contains(
                &measure_range(
                    format,
                    MeasureRangeArgs {
                        from: self.at,
                        to,
                        hail_mary: false,
                    },
                )
                .kind,
            )
    }

    fn may_pass(&self) -> bool {
        self.is_doing(Action::Pass) && self.is_carrying && carrier_may_pass(self.m)
    }

    fn passes(&mut self) {
        if !self.may_pass() {
            return;
        }
        let layout = self.m.format.layout;
        let everyone = [self.teammates.as_slice(), self.opponents.as_slice()].concat();
        let pass_types = weather_effects(self.m.weather).pass_types;
        for x in 0..layout.cols {
            for to in (-1..=layout.rows).map(|y| Square::new(x, y)) {
                if !self.is_pass_square(pass_types, to) {
                    continue;
                }
                let there = everyone.iter().find(|other| other.at == Some(to));
                let said = there.map_or(Said::To("passes to the empty square", to), |there| {
                    Said::Meets("passes to", there.id)
                });
                let command = Pass {
                    player: self.player.id,
                    x: to.column(),
                    y: to.row(),
                    hail_mary: None,
                };
                self.step(Command::Pass(command), said);
            }
        }
    }

    fn hail_marys(&mut self) {
        let has_range = weather_effects(self.m.weather)
            .pass_types
            .contains(&PassType::LongBomb);
        if !self.may_pass() || !self.player.has(Skill::HailMaryPass) || !has_range {
            return;
        }
        for mate in self.teammates.clone() {
            let is_far = |to: &Square| {
                range_value(self.at, *to).is_none()
                    && !path_crosses_off_pitch(&self.m.format, self.at, *to)
            };
            let Some(to) = mate.at.filter(is_far) else {
                continue;
            };
            let command = Pass {
                player: self.player.id,
                x: to.column(),
                y: to.row(),
                hail_mary: Some(true),
            };
            self.step(
                Command::Pass(command),
                Said::Meets("throws a Hail Mary Pass to", mate.id),
            );
        }
    }

    fn handoffs(&mut self) {
        if !self.is_doing(Action::Handoff) || !self.is_carrying {
            return;
        }
        let teammates = self.teammates.clone();
        for mate in legal_handoff_targets(self.player, &teammates) {
            let command = Handoff {
                player: self.player.id,
                target: mate.id,
            };
            self.step(
                Command::Handoff(command),
                Said::Meets("hands off to", mate.id),
            );
        }
    }

    fn fouls(&mut self) {
        if !self.is_doing(Action::Foul) {
            return;
        }
        for target in self.adjacent.clone() {
            let is_down = target.is(Status::Prone) || target.is(Status::Stunned);
            if let Some(at) = target.at.filter(|_| is_down) {
                let command = Foul {
                    player: self.player.id,
                    x: at.column(),
                    y: at.row(),
                };
                self.step(Command::Foul(command), Said::Meets("fouls", target.id));
            }
        }
    }

    fn throwable_mates(&self) -> Vec<&'a Player> {
        let thrown = &self.m.turn.spend.thrown;
        let can_throw = |mate: &&Player| {
            is_throwable_mate(self.player, mate)
                && mate.at.is_some_and(|at| at.is_beside(self.at))
                && !thrown.contains(&mate.id)
        };
        self.teammates.iter().copied().filter(can_throw).collect()
    }

    fn throws_teammate(&mut self) {
        if !self.is_doing(Action::ThrowTeamMate) || !self.is_standing() {
            return;
        }
        let aims: Vec<Square> = short_throw_aims(&self.m.format, self.at).collect();
        let player = self.player;
        for mate in self.throwable_mates() {
            let facings = if mate.has(Skill::Swoop) {
                SwoopFacing::ALL
            } else {
                &[]
            };
            for mode in team_mate_modes(player) {
                for swoop in core::iter::once(None).chain(facings.iter().copied().map(Some)) {
                    self.throws_at(
                        &aims,
                        &ThrowTeammate {
                            thrower: player.id,
                            teammate: mate.id,
                            x: 0,
                            y: 0,
                            mode: Some(mode),
                            swoop_facing: swoop,
                        },
                    );
                }
            }
        }
    }

    fn throws_at(&mut self, aims: &[Square], throw: &ThrowTeammate) {
        let Some(mode) = throw.mode else {
            return;
        };
        for &aim in aims {
            let command = ThrowTeammate {
                x: aim.column(),
                y: aim.row(),
                ..throw.clone()
            };
            let said = Said::Throws {
                mate: throw.teammate,
                aim,
                mode,
                swoop: throw.swoop_facing,
            };
            self.step(Command::ThrowTeammate(command), said);
        }
    }

    fn throws_bomb(&mut self) {
        if !self.is_doing(Action::ThrowBomb) || !self.is_standing() {
            return;
        }
        let format = self.m.format;
        for aim in short_throw_aims(&format, self.at) {
            let command = ThrowBomb {
                thrower: self.player.id,
                x: aim.column(),
                y: aim.row(),
            };
            self.step(
                Command::ThrowBomb(command),
                Said::To("throws a bomb at", aim),
            );
        }
    }

    fn all(mut self) -> Vec<Candidate> {
        self.lurches();
        self.stands_up();
        self.moves();
        self.jumps();
        self.blocks();
        self.multiple_blocks();
        self.gazes();
        self.replacements();
        self.passes();
        self.hail_marys();
        self.handoffs();
        self.fouls();
        self.throws_teammate();
        self.throws_bomb();
        self.punts();
        self.fumblerooskis();
        self.out
    }
}

#[must_use]
pub fn step_candidates(m: &Match, player: &Player, active: &Active) -> Vec<Candidate> {
    let mut out = Steps::new(m, player, active).map_or_default(Steps::all);
    let end = Command::EndActivation(EndActivation { player: player.id });
    let label = Label::Player(player.id, Said::Acts("ends their activation"));
    out.push(Candidate::of(CandidateKind::EndActivation, end, label));
    out
}
