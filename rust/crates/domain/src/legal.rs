pub mod menu;

use alloc::{format, string::String, sync::Arc, vec::Vec};

use crate::{
    commands::FormationPosition,
    game::Match,
    ids::{PlayerId, TeamId},
    inducements::match_inducements::spend_for,
    kickoff::kickoff_turn::{is_turn_running, kickoff_turn_allows},
    managers::{
        formation_manager::get_built_in_formations,
        movement_manager::{get_available_movements, squares_in_reach},
        player_action_manager::CommitReason,
        setup_manager::get_setup_status,
    },
    rules::{
        action_availability::{
            ActionAvailability, ActionAvailabilityInput, TurnFlags, can_blitz_to, can_foul_from,
            compute_action_availability, razzle_dazzle_allows,
        },
        balls::{ball_in_reach, ball_on_square},
        block_replacements::{
            block_replacement_label, direct_action, legal_block_replacement_targets,
        },
        handoff::legal_handoff_targets,
        square_set::SquareSet,
        turn_spend::{Targeted, open_targets},
    },
    service::activation::can_activate,
    square::Square,
    state::{
        player::Player,
        questions::Pending,
        setup::SetupTeam,
        turn::Razzle,
        words::{Action, BlockReplacement, Concession, Phase, Status, SubPhase},
    },
    validators::jump_reach::{Ground, MoveReach},
    wire::record,
};

record!(Against { blitz: Vec<TeamId> = "blitz", foul: Vec<TeamId> = "foul" });

record!(ReplacementAction {
    replacement: BlockReplacement = "blockReplacement", label: String = "label", direct: bool = "direct",
    blitz: bool = "blitz", direct_targets: Option<Vec<PlayerId>> = "directTargets" as maybe,
    blitz_targets: Option<Vec<PlayerId>> = "blitzTargets" as maybe,
});

record!(PlayerActions {
    player: PlayerId = "playerId", name: Arc<str> = "playerName", actions: Vec<Action> = "actions",
    against: Option<Against> = "against" as maybe, replacements: Vec<ReplacementAction> = "replacementActions",
    move_targets: Option<Vec<Square>> = "moveTargets" as maybe,
    block_targets: Option<Vec<PlayerId>> = "blockTargets" as maybe,
    foul_targets: Option<Vec<PlayerId>> = "foulTargets" as maybe,
    handoff_targets: Option<Vec<PlayerId>> = "handoffTargets" as maybe,
});

record!(SetupActions {
    status: SetupTeam = "status", placements: Vec<FormationPosition> = "placements",
    preset_names: Vec<String> = "presetNames", can_place: bool = "canPlace", can_apply_preset: bool = "canApplyPreset",
    can_choose_concession: bool = "canChooseConcession", can_confirm: bool = "canConfirm",
});

record!(LegalActions {
    phase: Phase = "phase", sub_phase: Option<SubPhase> = "subPhase", active_team: Option<TeamId> = "activeTeamId",
    pending: Option<Pending> = "pendingDecision", players: Vec<PlayerActions> = "players",
    can_end_turn: bool = "canEndTurn", setup: Option<SetupActions> = "setup" as maybe,
});

struct Field<'a> {
    m: &'a Match,
    opponents: Vec<&'a Player>,
    ground: Ground,
}

struct Acting<'f, 'a> {
    m: &'a Match,
    player: &'a Player,
    here: Square,
    opponents: &'f [&'a Player],
    teammates: Vec<&'a Player>,
    reachable: SquareSet,
}

fn all<'a>(players: impl Iterator<Item = &'a Player>) -> Vec<PlayerId> {
    players.map(|player| player.id).collect()
}

fn allowed<const N: usize>(entries: [(Action, bool); N]) -> Vec<Action> {
    entries
        .into_iter()
        .filter(|(_, is_allowed)| *is_allowed)
        .map(|(action, _)| action)
        .collect()
}

const fn launches_team_mate(availability: &ActionAvailability) -> bool {
    availability.throw_teammate || availability.kick_teammate
}

fn turn_allows(m: &Match, action: Action) -> bool {
    let is_spent = action == Action::ThrowBomb && m.turn.has_thrown_bomb
        || action == Action::SecureBall && m.turn.has_secured_ball;
    !is_spent && kickoff_turn_allows(m, action)
}

fn first_of_two_actions(m: &Match, player: PlayerId) -> Option<Action> {
    let active = m.active_as(player)?;
    let is_waiting = |razzle: &&Razzle| razzle.awaiting_second == Some(true);
    active
        .razzle
        .as_ref()
        .filter(is_waiting)?
        .actions
        .first()
        .copied()
}

impl<'a> Field<'a> {
    fn of(m: &'a Match, team: TeamId) -> Self {
        Self {
            m,
            opponents: m.opponents_of(team).collect(),
            ground: Ground::of(&m.format, m.everyone()),
        }
    }

    fn acting(&self, player: &'a Player) -> Option<Acting<'_, 'a>> {
        let m = self.m;
        let here = player.at.filter(|_| can_activate(m, player.id))?;
        Some(Acting {
            m,
            player,
            here,
            opponents: &self.opponents,
            teammates: m.teammates_of(player.id).collect(),
            reachable: squares_in_reach(m, &self.ground, player),
        })
    }
}

impl<'a> Acting<'_, 'a> {
    fn beside_ends(&self) -> SquareSet {
        let mut ends = self.reachable;
        ends.insert(self.here);
        ends.beside()
    }

    fn adjacent(&self) -> impl Iterator<Item = &'a Player> {
        self.opponents
            .iter()
            .copied()
            .filter(|other| other.at.is_some_and(|at| at.is_beside(self.here)))
    }

    fn adjacent_standing(&self) -> impl Iterator<Item = &'a Player> {
        self.adjacent().filter(|other| other.is(Status::Active))
    }

    fn adjacent_down(&self) -> impl Iterator<Item = &'a Player> {
        self.adjacent()
            .filter(|other| other.is(Status::Prone) || other.is(Status::Stunned))
    }

    fn availability(
        &self,
        committed: Option<CommitReason>,
        fallback: Option<Square>,
    ) -> ActionAvailability {
        let m = self.m;
        let ledger = spend_for(m, self.player.team);
        compute_action_availability(
            &m.format,
            &ActionAvailabilityInput {
                player: self.player,
                ball_position: ball_in_reach(m, self.here, &self.reachable).or(fallback),
                opponents: self.opponents,
                teammates: &self.teammates,
                reachable: &self.reachable,
                turn: TurnFlags::of(&m.turn, &ledger),
                has_moved_in_action: committed == Some(CommitReason::Movement),
            },
        )
    }

    fn against(&self, rivals: &[TeamId]) -> Against {
        let ledger = spend_for(self.m, self.player.team);
        let blitz: Vec<TeamId> =
            open_targets(&self.m.turn.spend, rivals, Targeted::Blitz).collect();
        let foul: Vec<TeamId> = open_targets(&ledger, rivals, Targeted::Foul).collect();
        if rivals.len() < 2 {
            return Against { blitz, foul };
        }
        let near = self.beside_ends();
        let reaches = |team: TeamId, is_near: fn(&Player, &SquareSet) -> bool| {
            self.opponents
                .iter()
                .any(|other| other.team == team && is_near(other, &near))
        };
        Against {
            blitz: blitz
                .into_iter()
                .filter(|&team| reaches(team, can_blitz_to))
                .collect(),
            foul: foul
                .into_iter()
                .filter(|&team| reaches(team, can_foul_from))
                .collect(),
        }
    }

    fn standing_actions(
        &self,
        availability: &ActionAvailability,
        against: &Against,
    ) -> Vec<Action> {
        let mut actions = allowed([
            (Action::Move, availability.can_move),
            (Action::Block, self.adjacent_standing().next().is_some()),
            (Action::MultipleBlock, availability.multiple_block),
            (Action::Blitz, !against.blitz.is_empty()),
            (
                Action::Pass,
                ball_on_square(self.m, self.here) && availability.pass,
            ),
            (Action::Handoff, availability.handoff),
            (Action::SecureBall, availability.secure_ball),
            (Action::ThrowTeamMate, launches_team_mate(availability)),
            (Action::Punt, availability.punt),
            (Action::Gaze, availability.gaze),
            (Action::ThrowBomb, availability.throw_bomb),
            (Action::Foul, !against.foul.is_empty() && availability.foul),
        ]);
        for action in availability
            .direct_block_replacements
            .iter()
            .copied()
            .map(direct_action)
        {
            if !actions.contains(&action) {
                actions.push(action);
            }
        }
        actions
    }

    fn declarable_actions(
        &self,
        availability: &ActionAvailability,
        against: &Against,
    ) -> Vec<Action> {
        if availability.ball_and_chain {
            return Vec::from([Action::BallAndChain]);
        }
        match self.player.status {
            Status::Active => self.standing_actions(availability, against),
            Status::Prone => allowed([
                (Action::Move, availability.can_move || availability.stand_up),
                (Action::Block, availability.block),
                (Action::Blitz, !against.blitz.is_empty()),
                (Action::Foul, !against.foul.is_empty()),
                (Action::ThrowTeamMate, launches_team_mate(availability)),
                (Action::Punt, availability.punt),
                (Action::Gaze, availability.gaze),
            ]),
            Status::Stunned
            | Status::Ko
            | Status::Injured
            | Status::Dead
            | Status::Reserve
            | Status::Removed => Vec::new(),
        }
    }

    fn actions(&self, availability: &ActionAvailability, against: &Against) -> Vec<Action> {
        let mut actions = self.declarable_actions(availability, against);
        let first = first_of_two_actions(self.m, self.player.id);
        actions.retain(|&action| {
            turn_allows(self.m, action)
                && first.is_none_or(|first| razzle_dazzle_allows(first, action))
        });
        actions
    }

    fn entry(&self) -> Option<PlayerActions> {
        let availability = self.availability(None, self.m.ball_square(0));
        let rivals = self
            .m
            .team_ids()
            .filter(|team| *team != self.player.team)
            .collect::<Vec<_>>();
        let against = self.against(&rivals);
        let actions = self.actions(&availability, &against);
        (!actions.is_empty()).then(|| PlayerActions {
            player: self.player.id,
            name: Arc::clone(&self.player.card.name),
            actions,
            against: (rivals.len() > 1).then_some(against),
            replacements: replacements(&availability),
            move_targets: None,
            block_targets: None,
            foul_targets: None,
            handoff_targets: None,
        })
    }

    fn with_targets(&self, entry: PlayerActions) -> PlayerActions {
        let near = self.beside_ends();
        let walks = get_available_movements(self.m, self.player, MoveReach::Walk);
        let blitz_targets = || {
            self.opponents
                .iter()
                .copied()
                .filter(|target| can_blitz_to(target, &near))
        };
        let aimed = |action: ReplacementAction| ReplacementAction {
            direct_targets: Some(all(legal_block_replacement_targets(
                self.player,
                self.opponents,
                action.replacement,
            ))),
            blitz_targets: Some(all(blitz_targets())),
            ..action
        };
        PlayerActions {
            replacements: entry.replacements.into_iter().map(aimed).collect(),
            move_targets: Some(walks.into_iter().map(|reached| reached.square).collect()),
            block_targets: Some(all(self.adjacent_standing())),
            foul_targets: Some(all(self.adjacent_down())),
            handoff_targets: Some(all(legal_handoff_targets(self.player, &self.teammates))),
            ..entry
        }
    }
}

fn replacements(availability: &ActionAvailability) -> Vec<ReplacementAction> {
    let describe = |&replacement: &BlockReplacement| {
        let direct = availability
            .direct_block_replacements
            .contains(&replacement);
        let blitz = availability.blitz_block_replacements.contains(&replacement);
        (direct || blitz).then(|| ReplacementAction {
            replacement,
            label: format!("Blitz (with {})", block_replacement_label(replacement)),
            direct,
            blitz,
            direct_targets: None,
            blitz_targets: None,
        })
    };
    BlockReplacement::ALL.iter().filter_map(describe).collect()
}

fn play_actions(m: &Match, focus: Option<PlayerId>) -> Vec<PlayerActions> {
    let Some(team) = m.active_team.filter(|_| is_turn_running(m)) else {
        return Vec::new();
    };
    let field = Field::of(m, team);
    let entry = |player| {
        let acting = field.acting(player)?;
        let entry = acting.entry()?;
        Some(if focus == Some(entry.player) {
            acting.with_targets(entry)
        } else {
            entry
        })
    };
    m.squad(team).filter_map(entry).collect()
}

fn setup_actions(m: &Match) -> Option<SetupActions> {
    let team = m.active_team.filter(|_| m.phase == Phase::Setup)?;
    let status = get_setup_status(m, team)?;
    let presets = if m.teams.len() == 2 {
        get_built_in_formations(m, team)
    } else {
        Vec::new()
    };
    let is_pending = status.concession == Concession::Pending;
    Some(SetupActions {
        placements: m.squad(team).filter_map(FormationPosition::of).collect(),
        preset_names: presets
            .iter()
            .map(|formation| formation.name.into())
            .collect(),
        can_place: !is_pending,
        can_apply_preset: !is_pending && status.swarming.is_none(),
        can_choose_concession: is_pending,
        can_confirm: status.can_confirm,
        status,
    })
}

fn enumerate_legal_actions(m: &Match, focus: Option<PlayerId>) -> LegalActions {
    let is_free = m.pending.is_none();
    LegalActions {
        phase: m.phase,
        sub_phase: m.sub_phase,
        active_team: m.active_team,
        pending: m.pending.clone(),
        players: if is_free {
            play_actions(m, focus)
        } else {
            Vec::new()
        },
        can_end_turn: is_free && is_turn_running(m),
        setup: if is_free { setup_actions(m) } else { None },
    }
}

#[must_use]
pub fn legal_actions(m: &Match) -> LegalActions {
    enumerate_legal_actions(m, None)
}

#[must_use]
pub fn legal_actions_for(m: &Match, focus: PlayerId) -> LegalActions {
    enumerate_legal_actions(m, Some(focus))
}
