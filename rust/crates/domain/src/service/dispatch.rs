use alloc::{format, vec::Vec};

use crate::{
    commands::{
        ApplyFormation, AssignAwardedTouchdown, AwardMvp, BallAndChain, Block, BrawlerRerollBlock,
        CancelAction, ChooseBlockResult, ChooseFollowUp, ChoosePushDirection, Command,
        ConfirmInducements, ConfirmSetup, DeclareAction, EndActivation, Foul, Fumblerooski,
        Handoff, Jump, KeepBlockDice, KickBall, KickoffMovePlayer, KickoffPlacePlayer,
        KickoffSelectPlayer, Move, MultipleBlock, Nothing, Pass, PlacePlayer, ProRerollBlock, Punt,
        ReadyWeather, RemoveInducement, RemovePlayer, SelectInducement, SelectKicker,
        SetupConcession, SpecialActionUse, Stab, StandUp, StartSetup, SwapPlayers, TeamRerollBlock,
        ThrowBomb, ThrowTeammate, Touchback, UseApothecary, VeteranRerollBlock,
    },
    events::{CoinFlip, Event, Rolled},
    game::{Flow, Match, fault},
    ids::PlayerId,
    inducements::{
        apothecary::resume_apothecary_decision, inducement_session::Purchase,
        pregame::assert_pregame_purchases_complete,
    },
    json::Json,
    kickoff::kickoff_event_manager as kickoff_step,
    managers::{
        ball_manager, block_manager, player_action_manager,
        setup_manager::{self, ConcessionChoice},
    },
    progression::match_stats,
    rules::{pitch_squares::is_standable_square, turn_spend::outside_target},
    service::{
        ball_actions, block_actions, declare_action, drive_lifecycle, inducements, match_start,
        move_actions, special_actions,
    },
    square::Square,
    state::{
        moves::BlockPair,
        player::Player,
        questions::{Answer, Pending},
        words::{Action, Phase, Status},
    },
    validators::block_validator::{AnalyzeBlockArgs, analyze_block},
};

const COIN_SIDES: u16 = 2;

macro_rules! handlers {
    (
        does { $($command:ident => $handler:path),+ $(,)? }
        only_answers { $($answer:ident),+ $(,)? }
        only_reads { $($query:ident),+ $(,)? }
    ) => {
        pub fn dispatch(m: &mut Match, command: &Command) -> Flow {
            match command {
                $(Command::$command(command) => $handler(m, command),)+
                $(Command::$answer(_))|+ => fault("no-decision-pending"),
                $(Command::$query(_))|+ => Ok(()),
            }
        }
    };
}

handlers! {
    does {
        CoinFlip => coin_flip, ReadyWeather => ready_weather, StartSetup => start_setup, PlacePlayer => place_player,
        RemovePlayer => remove_player, SwapPlayers => swap_players, ApplyFormation => apply_formation,
        SetupConcession => setup_concession, ConfirmSetup => confirm_setup, SelectKicker => select_kicker,
        KickBall => kick_ball, KickoffSelectPlayer => kickoff_select_player, KickoffMovePlayer => kickoff_move_player,
        KickoffPlacePlayer => kickoff_place_player, KickoffConfirm => kickoff_confirm, KickoffSkip => kickoff_skip,
        KickoffReselect => kickoff_reselect, DeclareAction => declare_action, CancelAction => cancel_action,
        Move => move_player, Fumblerooski => fumblerooski, Jump => jump, StandUp => stand_up, Block => block,
        MultipleBlock => multiple_block, Pass => pass, Punt => punt, Handoff => handoff, Foul => foul, Stab => stab,
        ThrowTeammate => throw_teammate, ThrowBomb => throw_bomb, BallAndChain => ball_and_chain,
        SpecialAction => special_action, EndActivation => end_activation, EndTurn => end_turn, AwardMvp => award_mvp,
        AssignAwardedTouchdown => assign_awarded_touchdown, KeepBlockDice => keep_block_dice,
        TeamRerollBlock => team_reroll_block, ProRerollBlock => pro_reroll_block,
        BrawlerRerollBlock => brawler_reroll_block, VeteranRerollBlock => veteran_reroll_block,
        ChooseBlockResult => choose_block_result, ChoosePushDirection => choose_push_direction,
        ChooseFollowUp => choose_follow_up, Touchback => touchback, UseApothecary => use_apothecary,
        SelectInducement => select_inducement, RemoveInducement => remove_inducement,
        ConfirmInducements => confirm_inducements,
    }
    only_answers {
        UseReroll, UseReaction, ChooseBiteTarget, ChooseInterception, ChooseInducement, ChooseFoulAssists, MoveReserve,
        KeepReserves, LendAssists,
    }
    only_reads { State, LegalActions, OfferInducements }
}

fn refuse_unless(outcome: Flow<bool>, refusal: &str) -> Flow {
    if outcome? { Ok(()) } else { fault(refusal) }
}

fn settle_pending(
    m: &mut Match,
    refusal: &str,
    answer: impl FnOnce(&mut Match) -> Flow<bool>,
) -> Flow {
    let pending = m.pending.take();
    if answer(m)? {
        return Ok(());
    }
    m.pending = pending;
    fault(refusal)
}

fn coin_flip(m: &mut Match, _: &Nothing) -> Flow {
    assert_pregame_purchases_complete(m)?;
    if !match_start::can_coin_flip(m) {
        return fault("coin-flip-only-before-first-drive");
    }
    let roll = m.dice.die(COIN_SIDES);
    let (heads, tails) = m.pair()?;
    let kicking_team = if roll == 1 { heads } else { tails };
    m.emit(Event::CoinFlip(CoinFlip { kicking_team }))?;
    let description = format!("Coin Toss: {} kicks", m.team(kicking_team)?.name());
    m.emit(Event::DiceRoll(Rolled {
        roll_type: "Coin Toss".into(),
        dice_type: "1d2".into(),
        value: Json::Whole(i64::from(roll)),
        total: roll,
        description,
        result_state: "none".into(),
        team: Some(kicking_team),
        context: None,
        seed: None,
    }))?;
    match_start::start_setup(m, Some(kicking_team))
}

fn ready_weather(m: &mut Match, command: &ReadyWeather) -> Flow {
    refuse_unless(
        match_start::ready_for_weather(m, command.team),
        "not-weather-time",
    )
}

fn start_setup(m: &mut Match, command: &StartSetup) -> Flow {
    match_start::start_setup(m, Some(command.kicking_team))
}

fn require_setup(m: &Match, outcome: Flow<bool>, fallback: &str) -> Flow {
    if outcome? {
        return Ok(());
    }
    fault(m.notes.last_setup_error.as_deref().unwrap_or(fallback))
}

fn place_player(m: &mut Match, command: &PlacePlayer) -> Flow {
    let outcome = setup_manager::place_player(m, command.player, Square::of(command.x, command.y));
    require_setup(m, outcome, "illegal-placement")
}

fn remove_player(m: &mut Match, command: &RemovePlayer) -> Flow {
    setup_manager::remove_player(m, command.player)
}

fn swap_players(m: &mut Match, command: &SwapPlayers) -> Flow {
    let outcome = setup_manager::swap_players(m, command.player1, command.player2);
    require_setup(m, outcome, "illegal-swap")
}

fn apply_formation(m: &mut Match, command: &ApplyFormation) -> Flow {
    let result = setup_manager::apply_formation(m, command.team, &command.formation)?;
    match result.skipped.first() {
        Some(skipped) if result.placed.is_empty() => fault(skipped.reason.clone()),
        Some(_) | None => Ok(()),
    }
}

fn setup_concession(m: &mut Match, command: &SetupConcession) -> Flow {
    let choice = if command.concede {
        ConcessionChoice::Concede
    } else {
        ConcessionChoice::PlayOn
    };
    let outcome = setup_manager::resolve_concession(m, command.team, choice);
    require_setup(m, outcome, "illegal-concession")
}

fn confirm_setup(m: &mut Match, command: &ConfirmSetup) -> Flow {
    let outcome = setup_manager::confirm_setup(m, command.team);
    require_setup(m, outcome, "illegal-setup")
}

fn select_kicker(m: &mut Match, command: &SelectKicker) -> Flow {
    drive_lifecycle::select_kicker(m, command.player)
}

fn kick_ball(m: &mut Match, command: &KickBall) -> Flow {
    if ball_manager::is_kick_under_way(m) {
        return fault("kick-already-in-the-air");
    }
    let target = Square::of(command.x, command.y);
    if !is_standable_square(&m.format, target) {
        return fault("kick-target-blocked");
    }
    ball_manager::kick_ball(m, command.player, target)
}

fn kickoff_select_player(m: &mut Match, command: &KickoffSelectPlayer) -> Flow {
    settle_pending(m, "invalid-kickoff-player", |m| {
        kickoff_step::toggle_player_selection(m, command.player)
    })
}

fn kickoff_move_player(m: &mut Match, command: &KickoffMovePlayer) -> Flow {
    let outcome = kickoff_step::move_player(m, command.player, Square::of(command.x, command.y));
    refuse_unless(outcome, "invalid-kickoff-move")
}

fn kickoff_place_player(m: &mut Match, command: &KickoffPlacePlayer) -> Flow {
    let square = Square::of(command.x, command.y);
    settle_pending(m, "invalid-kickoff-placement", |m| {
        kickoff_step::place_player(m, command.player, square)
    })
}

fn kickoff_confirm(m: &mut Match, _: &Nothing) -> Flow {
    settle_pending(
        m,
        "kickoff-step-not-confirmable",
        kickoff_step::confirm_step,
    )
}

fn kickoff_skip(m: &mut Match, _: &Nothing) -> Flow {
    settle_pending(m, "kickoff-step-not-skippable", kickoff_step::skip_step)
}

fn kickoff_reselect(m: &mut Match, _: &Nothing) -> Flow {
    refuse_unless(kickoff_step::reselect(m), "kickoff-turn-already-played")
}

fn declare_action(m: &mut Match, command: &DeclareAction) -> Flow {
    let own_team = m.player(command.player)?.team;
    if let Some(against) = command.against.filter(|&against| against == own_team) {
        return fault(format!("own-team-target:{}", m.team(against)?.card.key));
    }
    refuse_unless(
        declare_action::declare_action(m, command),
        "illegal-action-declaration",
    )
}

fn cancel_action(m: &mut Match, command: &CancelAction) -> Flow {
    refuse_unless(
        player_action_manager::cancel_action(m, command.player),
        "action-already-committed",
    )
}

fn move_player(m: &mut Match, command: &Move) -> Flow {
    move_actions::move_player(m, command.player, &command.path)
}

fn fumblerooski(m: &mut Match, command: &Fumblerooski) -> Flow {
    let square = Square::of(command.x, command.y);
    let outcome = move_actions::drop_ball_with_fumblerooski(m, command.player, square);
    refuse_unless(outcome, "illegal-fumblerooski")
}

fn jump(m: &mut Match, command: &Jump) -> Flow {
    move_actions::jump_player(m, command.player, Square::of(command.x, command.y))
}

fn stand_up(m: &mut Match, command: &StandUp) -> Flow {
    move_actions::stand_up(m, command.player)
}

fn is_declared_block(m: &Match, attacker: PlayerId) -> bool {
    m.active_as(attacker).is_some_and(|active| {
        let is_between_actions = active
            .razzle
            .as_ref()
            .is_some_and(|razzle| razzle.awaiting_second == Some(true));
        !is_between_actions
            && matches!(active.action, Some(Action::Block | Action::Blitz))
            && active.block_replacement.is_none()
    })
}

#[must_use]
pub fn has_used_blitz_block(m: &Match, attacker: PlayerId) -> bool {
    m.active.as_ref().is_some_and(|active| {
        active.player == attacker
            && active.action == Some(Action::Blitz)
            && active.blitz_block_used == Some(true)
    })
}

fn is_legal_block_target(m: &Match, attacker: &Player, defender: &Player) -> bool {
    let is_beside = attacker
        .at
        .zip(defender.at)
        .is_some_and(|(from, to)| from.is_beside(to));
    is_beside
        && defender.team != attacker.team
        && defender.is(Status::Active)
        && !outside_target(m.active.as_ref(), defender.team)
}

fn block(m: &mut Match, command: &Block) -> Flow {
    let Block { attacker, defender } = *command;
    let (blocker, target) = (m.player(attacker)?, m.player(defender)?);
    let mut rolling = block_actions::RollBlockDiceArgs {
        attacker,
        defender,
        num_dice: 0,
        is_attacker_choice: false,
    };
    if !is_declared_block(m, attacker) {
        if blocker.is(Status::Active) {
            return fault("block-not-declared");
        }
        return block_actions::roll_block_dice(m, rolling);
    }
    if has_used_blitz_block(m, attacker) {
        return fault("blitz-block-already-used");
    }
    if !is_legal_block_target(m, blocker, target) {
        return fault("illegal-block-target");
    }
    let all_players: Vec<&Player> = m.everyone().collect();
    let analysis = analyze_block(
        &m.format,
        &AnalyzeBlockArgs {
            attacker: blocker,
            defender: target,
            all_players: &all_players,
            active_team: m.active_team,
        },
    );
    rolling.num_dice = analysis.dice_count;
    rolling.is_attacker_choice = !analysis.is_uphill;
    block_actions::roll_block_dice(m, rolling)
}

fn multiple_block(m: &mut Match, command: &MultipleBlock) -> Flow {
    block_actions::multiple_block(m, command.attacker, [command.defender1, command.defender2])
}

fn pass(m: &mut Match, command: &Pass) -> Flow {
    ball_actions::throw_ball(m, command)
}

fn punt(m: &mut Match, command: &Punt) -> Flow {
    ball_actions::punt_ball(m, command.player, Square::of(command.x, command.y))
}

fn handoff(m: &mut Match, command: &Handoff) -> Flow {
    ball_actions::hand_off_ball(m, command.player, command.target)
}

fn foul(m: &mut Match, command: &Foul) -> Flow {
    special_actions::foul_player(m, command.player, Square::of(command.x, command.y))
}

fn stab(m: &mut Match, command: &Stab) -> Flow {
    let outcome = special_actions::stab_player(m, command.attacker, command.defender);
    refuse_unless(outcome, "illegal-stab-target")
}

fn throw_teammate(m: &mut Match, command: &ThrowTeammate) -> Flow {
    special_actions::throw_teammate(m, command)
}

fn throw_bomb(m: &mut Match, command: &ThrowBomb) -> Flow {
    special_actions::throw_bomb(m, command.thrower, Square::of(command.x, command.y))
}

fn ball_and_chain(m: &mut Match, command: &BallAndChain) -> Flow {
    special_actions::ball_and_chain(m, command.player, Square::of(command.x, command.y))
}

fn special_action(m: &mut Match, command: &SpecialActionUse) -> Flow {
    refuse_unless(
        special_actions::perform_special_action(m, command),
        "illegal-special-action-target",
    )
}

fn end_activation(m: &mut Match, command: &EndActivation) -> Flow {
    m.finish_activation(command.player)
}

fn end_turn(m: &mut Match, _: &Nothing) -> Flow {
    m.end_turn()
}

fn award_mvp(m: &mut Match, command: &AwardMvp) -> Flow {
    if m.phase != Phase::GameOver {
        return fault("mvp-only-after-match");
    }
    let nominated = u16::try_from(command.nominated_players.len()).unwrap_or(u16::MAX);
    let roll = m.dice.die(nominated);
    match_stats::award_mvp(m, command, roll)
}

fn assign_awarded_touchdown(m: &mut Match, command: &AssignAwardedTouchdown) -> Flow {
    if m.phase != Phase::GameOver {
        return fault("awarded-touchdown-only-after-match");
    }
    match_stats::assign_awarded_touchdown(m, command.player)
}

fn keep_block_dice(m: &mut Match, command: &KeepBlockDice) -> Flow {
    block_manager::keep_block_dice(m, command.attacker)
}

fn team_reroll_block(m: &mut Match, command: &TeamRerollBlock) -> Flow {
    block_manager::team_reroll_block(m, command.attacker)
}

fn pro_reroll_block(m: &mut Match, command: &ProRerollBlock) -> Flow {
    block_manager::pro_reroll_block_die(m, command.attacker, command.die_index)
}

fn brawler_reroll_block(m: &mut Match, command: &BrawlerRerollBlock) -> Flow {
    block_manager::brawler_reroll_block_die(m, command.attacker)
}

fn veteran_reroll_block(m: &mut Match, command: &VeteranRerollBlock) -> Flow {
    block_manager::veteran_reroll_block(m, command.attacker)
}

fn choose_block_result(m: &mut Match, command: &ChooseBlockResult) -> Flow {
    let Some(Pending::BlockDice(pending)) = &m.pending else {
        return fault("no-pending-block-dice");
    };
    let choice = usize::try_from(command.index)
        .ok()
        .and_then(|index| pending.options.get(index))
        .copied();
    let pair = BlockPair {
        attacker: pending.attacker,
        defender: pending.defender,
    };
    let Some(choice) = choice else {
        return fault("invalid-block-result-index");
    };
    m.pending = None;
    block_actions::resolve_block(m, pair, choice.0)
}

fn choose_push_direction(m: &mut Match, command: &ChoosePushDirection) -> Flow {
    let Some(Pending::PushDirection(pending)) = &m.pending else {
        return fault("no-pending-push-direction");
    };
    let direction = Square::of(command.x, command.y);
    if !pending.options.contains(&direction) {
        return fault("invalid-push-direction");
    }
    let push = block_actions::ExecutePushArgs {
        attacker: pending.attacker,
        defender: pending.defender,
        direction,
        result: pending.result.clone(),
    };
    m.pending = None;
    block_actions::execute_push(m, push)
}

fn choose_follow_up(m: &mut Match, command: &ChooseFollowUp) -> Flow {
    let Some(Pending::FollowUp(pending)) = m.pending.take() else {
        return fault("no-pending-follow-up");
    };
    m.held_follow_up = None;
    let attacker = pending.attacker;
    if !command.follow_up {
        return m.finish_block_activation(attacker);
    }
    let was_thirsty = is_thirsty(m, attacker);
    m.follow_up_push(attacker, pending.target)?;
    if was_thirsty && !is_thirsty(m, attacker) {
        m.finish_caller_later(move |m| m.finish_block_activation(attacker));
        return Ok(());
    }
    m.finish_block_activation(attacker)
}

fn is_thirsty(m: &Match, player: PlayerId) -> bool {
    m.active_as(player)
        .is_some_and(|active| active.bloodlust_unsated == Some(true))
}

fn touchback(m: &mut Match, command: &Touchback) -> Flow {
    settle_pending(m, "invalid-touchback-player", |m| {
        ball_manager::award_touchback(m, command.player)
    })
}

fn use_apothecary(m: &mut Match, command: &UseApothecary) -> Flow {
    m.pending = None;
    resume_apothecary_decision(m, &Answer::Accept(command.accept))
}

fn select_inducement(m: &mut Match, command: &SelectInducement) -> Flow {
    let purchase = Purchase {
        inducement: &command.inducement,
        quantity: command.quantity,
    };
    inducements::select_inducement(m, command.team, purchase)
}

fn remove_inducement(m: &mut Match, command: &RemoveInducement) -> Flow {
    inducements::select_inducement(
        m,
        command.team,
        Purchase {
            inducement: &command.inducement,
            quantity: 0,
        },
    )
}

fn confirm_inducements(m: &mut Match, command: &ConfirmInducements) -> Flow {
    inducements::confirm_inducements(m, command.team)
}
