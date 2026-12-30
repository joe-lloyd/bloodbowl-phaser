use alloc::vec::Vec;

use crate::{
    rules::{
        block_replacements::{
            HasReachableBlockReplacementTargetArgs, has_reachable_block_replacement_target,
            legal_block_replacement_targets,
        },
        jump::{LegalJumpTargetsArgs, legal_jump_targets, may_jump_anything},
        secure_ball::can_secure_ball,
        square_set::SquareSet,
        throw_teammate::is_throwable_mate,
        turn_spend::{Declaration, fresh_spend, may_spend},
    },
    skill::Skill,
    square::Square,
    state::{
        player::Player,
        turn::{Spend, Turn},
        words::{Action, BlockReplacement, ConditionKind, Status},
    },
    variants::Format,
};

const fn has_move(action: Action) -> bool {
    match action {
        Action::Move
        | Action::Blitz
        | Action::Pass
        | Action::Handoff
        | Action::Foul
        | Action::SecureBall
        | Action::ThrowTeamMate
        | Action::Punt
        | Action::Gaze
        | Action::BallAndChain => true,
        Action::Block
        | Action::MultipleBlock
        | Action::Special
        | Action::Stab
        | Action::BreatheFire
        | Action::Vomit
        | Action::Chomp
        | Action::Chainsaw
        | Action::ThrowBomb
        | Action::Forgoe => false,
    }
}

#[must_use]
pub fn uses_base_move(action: Action) -> bool {
    has_move(action) && action != Action::BallAndChain
}

#[must_use]
pub fn razzle_dazzle_allows(first: Action, second: Action) -> bool {
    first != second && !(has_move(first) && has_move(second))
}

#[derive(Clone, Copy, Debug)]
#[expect(
    clippy::struct_excessive_bools,
    reason = "each one is a separate thing the team did this turn"
)]
pub struct TurnFlags<'a> {
    pub spend: &'a Spend,
    pub has_thrown_team_mate: bool,
    pub has_kicked_team_mate: bool,
    pub has_punted: bool,
    pub has_thrown_bomb: bool,
    pub has_secured_ball: bool,
}

impl<'a> TurnFlags<'a> {
    #[must_use]
    pub const fn of(turn: &Turn, spend: &'a Spend) -> Self {
        Self {
            spend,
            has_thrown_team_mate: turn.has_thrown_team_mate,
            has_kicked_team_mate: turn.has_kicked_team_mate,
            has_punted: turn.has_punted,
            has_thrown_bomb: turn.has_thrown_bomb,
            has_secured_ball: turn.has_secured_ball,
        }
    }

    const fn unspent(spend: &'a Spend) -> Self {
        Self {
            spend,
            has_thrown_team_mate: false,
            has_kicked_team_mate: false,
            has_punted: false,
            has_thrown_bomb: false,
            has_secured_ball: false,
        }
    }

    fn is_team_mate_throw_spent(self, format: &Format) -> bool {
        if format.rules.format.does_team_mate_throw_use_pass {
            !may_spend(format, self.spend, Declaration::Pass)
        } else {
            self.has_thrown_team_mate
        }
    }
}

#[must_use]
pub fn team_mate_throw_spent(format: &Format, turn: &Turn) -> bool {
    TurnFlags::of(turn, &turn.spend).is_team_mate_throw_spent(format)
}

#[derive(Clone, Copy)]
pub struct ActionAvailabilityInput<'a> {
    pub player: &'a Player,
    pub ball_position: Option<Square>,
    pub opponents: &'a [&'a Player],
    pub teammates: &'a [&'a Player],
    pub reachable: &'a [Square],
    pub turn: TurnFlags<'a>,
    pub has_moved_in_action: bool,
}

#[derive(Clone, Debug, Default, PartialEq, Eq)]
#[expect(
    clippy::struct_excessive_bools,
    reason = "each one is a separate action the player may take"
)]
pub struct ActionAvailability {
    pub can_move: bool,
    pub block: bool,
    pub multiple_block: bool,
    pub jump: bool,
    pub blitz: bool,
    pub pass: bool,
    pub punt: bool,
    pub handoff: bool,
    pub foul: bool,
    pub stand_up: bool,
    pub secure_ball: bool,
    pub gaze: bool,
    pub throw_teammate: bool,
    pub kick_teammate: bool,
    pub throw_bomb: bool,
    pub ball_and_chain: bool,
    pub direct_block_replacements: Vec<BlockReplacement>,
    pub blitz_block_replacements: Vec<BlockReplacement>,
}

fn is_down(player: &Player) -> bool {
    player.is(Status::Prone) || player.is(Status::Stunned)
}

fn is_held_in_place(player: &Player) -> bool {
    player.has_condition(ConditionKind::Rooted) || player.has_condition(ConditionKind::Chomped)
}

fn does_end_next_to(target: &Player, end_squares: &[Square]) -> bool {
    target
        .at
        .is_some_and(|at| end_squares.iter().any(|square| square.is_beside(at)))
}

#[must_use]
pub fn can_blitz_to(target: &Player, end_squares: &[Square]) -> bool {
    target.is(Status::Active) && does_end_next_to(target, end_squares)
}

#[must_use]
pub fn can_foul_from(target: &Player, end_squares: &[Square]) -> bool {
    is_down(target) && does_end_next_to(target, end_squares)
}

struct ActingBoard<'a> {
    format: &'a Format,
    input: &'a ActionAvailabilityInput<'a>,
    here: Square,
    near: SquareSet,
    is_ball_reachable: bool,
}

impl<'a> ActingBoard<'a> {
    fn new(format: &'a Format, input: &'a ActionAvailabilityInput<'a>, here: Square) -> Self {
        let ends: SquareSet = input.reachable.iter().copied().chain([here]).collect();
        Self {
            format,
            input,
            here,
            near: ends.beside(),
            is_ball_reachable: input
                .ball_position
                .is_some_and(|ball| input.reachable.contains(&ball)),
        }
    }

    fn can_have_ball(&self) -> bool {
        self.is_ball_reachable || self.input.ball_position == Some(self.here)
    }

    fn can_end_beside(&self, target: &Player) -> bool {
        target.at.is_some_and(|at| self.near.has(at))
    }

    const fn is_fresh(&self) -> bool {
        !self.input.has_moved_in_action
    }

    fn may_spend(&self, declaration: Declaration) -> bool {
        may_spend(self.format, self.input.turn.spend, declaration)
    }

    fn is_blitzable(&self, target: &Player) -> bool {
        self.may_spend(Declaration::Blitz(target.team))
    }

    fn can_blitz(&self) -> bool {
        self.is_fresh()
            && self.input.opponents.iter().any(|enemy| {
                enemy.is(Status::Active) && self.can_end_beside(enemy) && self.is_blitzable(enemy)
            })
    }

    fn can_foul(&self) -> bool {
        self.is_fresh()
            && self.input.opponents.iter().any(|enemy| {
                is_down(enemy)
                    && self.can_end_beside(enemy)
                    && self.may_spend(Declaration::Foul(enemy.team))
            })
    }

    fn can_give_ball_away(&self, by: Declaration) -> bool {
        self.is_fresh()
            && self.can_have_ball()
            && !self.input.player.has(Skill::MyBall)
            && self.may_spend(by)
    }

    fn can_hand_off(&self) -> bool {
        self.can_give_ball_away(Declaration::Handoff)
            && self
                .input
                .teammates
                .iter()
                .any(|mate| mate.has_tackle_zone() && self.can_end_beside(mate))
    }

    fn adjacent_enemies(&self) -> usize {
        let is_adjacent = |enemy: &&&Player| {
            enemy.is(Status::Active) && enemy.at.is_some_and(|at| at.is_beside(self.here))
        };
        self.input.opponents.iter().filter(is_adjacent).count()
    }

    fn can_block(&self) -> bool {
        let player = self.input.player;
        let is_up = player.is(Status::Active) || player.has(Skill::JumpUp);
        is_up && self.is_fresh() && self.adjacent_enemies() > 0
    }

    fn can_block_several(&self) -> bool {
        self.input.player.has(Skill::MultipleBlock)
            && self.is_fresh()
            && self.adjacent_enemies() >= 2
    }

    fn others(&self) -> Vec<&'a Player> {
        self.input
            .opponents
            .iter()
            .chain(self.input.teammates)
            .copied()
            .collect()
    }

    fn can_jump(&self) -> bool {
        let player = self.input.player;
        let is_over_someone =
            |other: &&Player| is_down(other) && other.at.is_some_and(|at| at.is_beside(self.here));
        let mut everyone = self.input.opponents.iter().chain(self.input.teammates);
        if !player.is(Status::Active)
            || !(may_jump_anything(player) || everyone.any(is_over_someone))
        {
            return false;
        }
        let args = LegalJumpTargetsArgs {
            player,
            from: self.here,
            players: &self.others(),
        };
        !legal_jump_targets(self.format, args).is_empty()
    }

    fn can_gaze(&self) -> bool {
        self.input.player.has(Skill::HypnoticGaze)
            && self
                .input
                .opponents
                .iter()
                .any(|enemy| enemy.is(Status::Active) && self.can_end_beside(enemy))
    }

    fn has_mate_to_launch(&self) -> bool {
        let thrown = &self.input.turn.spend.thrown;
        self.input.teammates.iter().any(|mate| {
            is_throwable_mate(self.input.player, mate)
                && !thrown.contains(&mate.id)
                && self.can_end_beside(mate)
        })
    }

    fn can_throw_teammate(&self) -> bool {
        self.input.player.has(Skill::ThrowTeamMate)
            && !self.input.turn.is_team_mate_throw_spent(self.format)
            && self.has_mate_to_launch()
    }

    fn can_kick_teammate(&self) -> bool {
        self.input.player.has(Skill::KickTeamMate)
            && !self.input.turn.has_kicked_team_mate
            && self.has_mate_to_launch()
    }

    fn can_throw_bomb(&self) -> bool {
        let player = self.input.player;
        self.is_fresh()
            && !self.input.turn.has_thrown_bomb
            && player.has(Skill::Bombardier)
            && player.is(Status::Active)
    }

    fn can_punt(&self) -> bool {
        let player = self.input.player;
        !self.input.turn.has_punted
            && player.has(Skill::Punt)
            && (player.is(Status::Active) || player.is(Status::Prone))
            && self.can_have_ball()
    }

    fn can_secure_ball(&self) -> bool {
        let ActionAvailabilityInput {
            player,
            ball_position,
            turn,
            ..
        } = *self.input;
        self.is_ball_reachable
            && !turn.has_secured_ball
            && !player.has(Skill::Unsteady)
            && can_secure_ball(player, ball_position, &self.others())
    }

    fn can_end_with(&self, action: Action) -> bool {
        match action {
            Action::Pass => self.can_give_ball_away(Declaration::Pass),
            Action::Punt => self.can_punt(),
            Action::Handoff => self.can_hand_off(),
            Action::Foul => self.can_foul(),
            Action::Gaze => self.can_gaze(),
            Action::ThrowTeamMate => self.can_throw_teammate() || self.can_kick_teammate(),
            Action::Move
            | Action::Block
            | Action::MultipleBlock
            | Action::Blitz
            | Action::SecureBall
            | Action::Special
            | Action::Stab
            | Action::BreatheFire
            | Action::Vomit
            | Action::Chomp
            | Action::Chainsaw
            | Action::ThrowBomb
            | Action::BallAndChain
            | Action::Forgoe => false,
        }
    }

    fn direct_block_replacements(&self) -> Vec<BlockReplacement> {
        let ActionAvailabilityInput {
            player, opponents, ..
        } = *self.input;
        let has_target = |replacement: &BlockReplacement| {
            legal_block_replacement_targets(player, opponents, *replacement)
                .next()
                .is_some()
        };
        let is_able = self.is_fresh() && player.is(Status::Active);
        BlockReplacement::ALL
            .iter()
            .copied()
            .filter(|_| is_able)
            .filter(has_target)
            .collect()
    }

    fn blitz_block_replacements(&self) -> Vec<BlockReplacement> {
        let ActionAvailabilityInput {
            player: attacker,
            opponents,
            reachable,
            ..
        } = *self.input;
        if !self.is_fresh() {
            return Vec::new();
        }
        let targets: Vec<&Player> = opponents
            .iter()
            .copied()
            .filter(|target| self.is_blitzable(target))
            .collect();
        let has_target = |&replacement: &BlockReplacement| {
            has_reachable_block_replacement_target(HasReachableBlockReplacementTargetArgs {
                attacker,
                opponents: &targets,
                reachable,
                replacement,
            })
        };
        BlockReplacement::ALL
            .iter()
            .copied()
            .filter(has_target)
            .collect()
    }
}

#[must_use]
pub fn compute_action_availability(
    format: &Format,
    input: &ActionAvailabilityInput,
) -> ActionAvailability {
    let player = input.player;
    let Some(here) = player
        .at
        .filter(|_| !player.has_acted && !player.is(Status::Stunned))
    else {
        return ActionAvailability::default();
    };
    if player.has(Skill::BallAndChain) && player.is(Status::Active) {
        return ActionAvailability {
            ball_and_chain: true,
            ..ActionAvailability::default()
        };
    }
    let board = ActingBoard::new(format, input, here);
    let is_free = !is_held_in_place(player);
    ActionAvailability {
        can_move: is_free,
        block: board.can_block(),
        multiple_block: board.can_block_several(),
        jump: is_free && board.can_jump(),
        blitz: board.can_blitz(),
        pass: board.can_give_ball_away(Declaration::Pass),
        punt: board.can_punt(),
        handoff: board.can_hand_off(),
        foul: board.can_foul(),
        stand_up: player.is(Status::Prone),
        secure_ball: is_free && board.can_secure_ball(),
        gaze: board.can_gaze(),
        throw_teammate: board.can_throw_teammate(),
        kick_teammate: board.can_kick_teammate(),
        throw_bomb: board.can_throw_bomb(),
        ball_and_chain: false,
        direct_block_replacements: board.direct_block_replacements(),
        blitz_block_replacements: board.blitz_block_replacements(),
    }
}

#[derive(Clone, Copy)]
pub struct ActsFromHereArgs<'a> {
    pub player: &'a Player,
    pub ball_position: Option<Square>,
    pub opponents: &'a [&'a Player],
    pub teammates: &'a [&'a Player],
}

#[must_use]
pub fn acts_from_here(format: &Format, action: Action, args: ActsFromHereArgs) -> bool {
    let ActsFromHereArgs {
        player,
        ball_position,
        opponents,
        teammates,
    } = args;
    let Some(here) = player
        .at
        .filter(|_| player.is(Status::Active) && !player.has_acted)
    else {
        return false;
    };
    if player.has(Skill::BallAndChain) {
        return false;
    }
    let spend = fresh_spend();
    let input = ActionAvailabilityInput {
        player,
        ball_position,
        opponents,
        teammates,
        reachable: &[],
        turn: TurnFlags::unspent(&spend),
        has_moved_in_action: false,
    };
    ActingBoard::new(format, &input, here).can_end_with(action)
}
