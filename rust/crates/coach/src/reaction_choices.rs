use alloc::{rc::Rc, vec::Vec};

use domain::{
    ids::{PlayerId, TeamId},
    managers::{
        ball_paths::{KickoffRun, kickoff_on_the_ball_path},
        block_activation::hit_and_run_squares,
        dump_off::dump_off_target,
    },
    operations::on_the_ball::{OnTheBallMove, OnTheBallStep, on_the_ball_steps},
    rolls::required_roll,
    rules::roll_preview::{CatchTargetArgs, catch_target},
    skill::Skill,
    skills::{contexts::CatchOrigin, reroll_arbiter::skill_reroll_available},
    square::Square,
    state::{
        player::Player,
        questions::ReactionQuestion,
        turn::Active,
        words::{Action, BlockReplacement, Stat},
    },
};

use crate::{
    activation_context::Context,
    activations::{BlitzBlock, ContinuationPlansArgs, continuation},
    ball_activations::carrier_square,
    block_strength::{BlockStage, projected_block},
    board::{
        BallView, Board, BoardMove, FieldPlayer, carried_by, distance, first_ball, map_balls,
        project_board, standing, to_goal,
    },
    bullseye_choice::rerolls_scatter,
    chance::{CERTAIN, IMPOSSIBLE, d6, pass_roll, roll_chance, with_reroll},
    foul_activations::foul_at,
    pass_range::pass_range,
    replacement_activations::replacement_down,
    reposition_activations::{role_squares, role_values, square_worth},
    taunt_choice::taunts,
    throw_spots::{Aimed, pass_odds},
    wrestle::Matchup,
};

fn ours<'b>(c: &'b Context, player: PlayerId) -> Option<&'b FieldPlayer> {
    c.board.ours().iter().find(|own| own.id == player)
}

fn theirs<'b>(c: &'b Context, player: Option<PlayerId>) -> Option<&'b FieldPlayer> {
    c.board
        .theirs()
        .iter()
        .find(|rival| Some(rival.id) == player)
}

fn active<'a>(c: &Context<'a>) -> Option<&'a Active> {
    c.board.game.active.as_ref()
}

fn active_player(c: &Context) -> Option<PlayerId> {
    active(c).map(|active| active.player)
}

fn is_reroll_ready(c: &Context, player: &Player, skill: Skill) -> bool {
    player.has(skill) && skill_reroll_available(c.board.game, player.id, skill)
}

fn skill_reroll(c: &Context, (player, skill): (&Player, Skill), chance: f64) -> f64 {
    if is_reroll_ready(c, player, skill) {
        with_reroll(chance)
    } else {
        chance
    }
}

fn moved_ball(ball: &BallView, moved: &FieldPlayer) -> BallView {
    match ball {
        BallView::Carried { id, carrier, .. } if carrier.id == moved.id => BallView::Carried {
            id: *id,
            at: moved.at,
            carrier: moved.clone(),
        },
        BallView::Carried { .. } | BallView::Loose { .. } | BallView::None { .. } => ball.clone(),
    }
}

fn shadows(c: &Context, pending: &ReactionQuestion) -> Option<bool> {
    let own = ours(c, pending.player)?;
    let rival = theirs(c, pending.opponent)?;
    let to = pending.square?;
    if carried_by(&c.board, own.id).is_some() {
        return Some(false);
    }
    let moved = rival.moved(to);
    let mut board = c.board.with_players(core::slice::from_ref(&moved));
    board.balls = map_balls(&c.board, |ball| moved_ball(ball, &moved));
    let after = Context {
        board: Rc::new(board),
        ..c.clone()
    };
    let roles = role_values(own, &role_squares(&after));
    Some(roles.at(rival.at) >= roles.at(own.at))
}

fn blitz_left(c: &Context, attacker: &FieldPlayer) -> f64 {
    if active(c).and_then(|active| active.action) != Some(Action::Blitz) {
        return 0.0;
    }
    let plan = continuation(&ContinuationPlansArgs {
        board: Rc::clone(&c.board),
        w: Rc::clone(&c.w),
        player: attacker.clone(),
        action: Action::Blitz,
        blitz_block: BlitzBlock::Used,
        available: c.available.clone(),
        skill_plans: c.skill_plans,
        turn_left: None,
    });
    plan.map_or(0.0, |plan| plan.value.max(0.0))
}

fn pile_drives(c: &Context, pending: &ReactionQuestion) -> Option<bool> {
    let attacker = ours(c, pending.player)?;
    let target = theirs(c, pending.opponent)?;
    let foul = foul_at(c, (attacker, target), attacker.at);
    let placed_prone = square_worth(c, attacker, &role_squares(c)).at(attacker.at) + c.w.stand_up;
    let dropped = if carried_by(&c.board, attacker.id).is_some() {
        c.turnover + c.w.ball_loss
    } else {
        0.0
    };
    Some(foul > placed_prone + dropped + blitz_left(c, attacker))
}

fn replacement_of(active: &Active) -> Option<BlockReplacement> {
    active
        .block_replacement
        .or_else(|| BlockReplacement::from_word(active.action?.word()))
}

#[derive(Clone, Copy)]
struct Threatened<'b> {
    attacker: &'b FieldPlayer,
    defender: &'b FieldPlayer,
}

fn loses_ball_or_falls(board: &Board, threat: Threatened, stage: BlockStage) -> f64 {
    let Threatened { attacker, defender } = threat;
    let Some(active) = board.game.active.as_ref() else {
        return 0.0;
    };
    if let Some(replacement) = replacement_of(active) {
        return replacement_down(&board.game.format, replacement, (attacker, defender));
    }
    if !matches!(active.action, Some(Action::Block | Action::Blitz)) {
        return 0.0;
    }
    let is_blitz = active.action == Some(Action::Blitz);
    let odds = projected_block(
        board,
        &Matchup {
            is_blitz,
            ..Matchup::of(attacker, defender)
        },
        stage,
    );
    odds.knockdown + odds.strip
}

fn catch_from_pass(c: &Context, player: &FieldPlayer, opponents: &[FieldPlayer]) -> f64 {
    d6(catch_target(
        c.board.game,
        &CatchTargetArgs {
            player,
            opponents,
            origin: CatchOrigin::Pass,
        },
    ))
}

fn dump_off_completes(c: &Context, passer: &FieldPlayer, receiver: &FieldPlayer) -> f64 {
    let Some(range) = pass_range(&c.board.game.format, passer.at, receiver.at) else {
        return 0.0;
    };
    let opponents = c.board.theirs();
    let odds = pass_odds(
        c,
        &Aimed {
            thrower: passer,
            mate: receiver,
            aim: receiver.at,
            range,
            opponents,
        },
    );
    let retry = if is_reroll_ready(c, passer, Skill::Pass) {
        CERTAIN
    } else {
        IMPOSSIBLE
    };
    let thrown = roll_chance(&pass_roll(passer, odds.target, odds.strays), retry);
    thrown
        * skill_reroll(
            c,
            (receiver, Skill::Catch),
            catch_from_pass(c, receiver, opponents),
        )
}

fn everyone<'b>(c: &'b Context) -> Vec<&'b Player> {
    c.board.everyone().iter().map(|player| &**player).collect()
}

fn dumps_off(c: &Context, pending: &ReactionQuestion) -> Option<bool> {
    let passer = ours(c, pending.player)?;
    let attacker = theirs(c, active_player(c))?;
    let target = dump_off_target(&c.board.game.format, passer, &everyone(c));
    let Some(receiver) = target
        .and_then(|target| target.receiver)
        .and_then(|receiver| ours(c, receiver))
    else {
        return Some(false);
    };
    let kept = dump_off_completes(c, passer, receiver);
    let threat = Threatened {
        attacker,
        defender: passer,
    };
    Some(kept > 1.0 - loses_ball_or_falls(&c.board, threat, BlockStage::Declared))
}

fn hits_and_runs(c: &Context, pending: &ReactionQuestion) -> Option<bool> {
    let own = ours(c, pending.player)?;
    let to = *hit_and_run_squares(&c.board.game.format, own, &everyone(c)).first()?;
    if carried_by(&c.board, own.id).is_some() {
        return Some(
            to_goal(&c.board, to) == 0
                || carrier_square(c, to, own) > carrier_square(c, own.at, own),
        );
    }
    let worth = square_worth(c, own, &role_squares(c));
    Some(worth.at(to) > worth.at(own.at))
}

fn kickoff_run(c: &Context, pending: &ReactionQuestion) -> Option<bool> {
    let board = &c.board;
    let own = ours(c, pending.player)?;
    let ball = first_ball(board).at()?;
    let (home, away) = board.game.pair().ok()?;
    let kicking = if away == board.us {
        TeamId::FIRST
    } else {
        TeamId::SECOND
    };
    let opponents: Vec<&Player> = board
        .game
        .squad(if away == board.us { home } else { away })
        .collect();
    let run = KickoffRun {
        players: &everyone(c),
        opponents: &opponents,
        kicking,
        ball,
    };
    let end = *kickoff_on_the_ball_path(&board.game.format, own, &run).last()?;
    Some(distance(end, ball) < distance(own.at, ball))
}

struct Run<'b> {
    own: &'b FieldPlayer,
    end: Square,
    target: Square,
}

fn catch_swing(c: &Context, run: &Run) -> f64 {
    let caught_at = |rival: &&FieldPlayer| standing(rival) && rival.at == run.target;
    let Some(receiver) = c.board.theirs().iter().find(caught_at) else {
        return 0.0;
    };
    let moved_to = |player: &FieldPlayer| {
        if player.id == run.own.id {
            player.moved(run.end)
        } else {
            player.clone()
        }
    };
    let moved: Vec<FieldPlayer> = c.board.ours().iter().map(moved_to).collect();
    let before = catch_from_pass(c, receiver, c.board.ours());
    (before - catch_from_pass(c, receiver, &moved)) * c.w.ball_loss
}

fn stays_up(c: &Context, own: &FieldPlayer, steps: &[OnTheBallStep]) -> f64 {
    let dodges = steps.iter().filter_map(|step| step.dodge);
    dodges.fold(1.0, |up, dodge| {
        let chance = d6(required_roll(own.stats.get(Stat::Ag), -dodge.markers));
        up * skill_reroll(c, (own, Skill::Dodge), chance)
    })
}

fn pass_run(c: &Context, pending: &ReactionQuestion, target: Square) -> Option<bool> {
    let own = ours(c, pending.player)?;
    let passer = theirs(c, active_player(c))?;
    let steps = on_the_ball_steps(
        c.board.game,
        OnTheBallMove {
            passer,
            reactor: own,
            target,
        },
    );
    let end = steps.last()?.to;
    let up = stays_up(c, own, &steps);
    Some(up * catch_swing(c, &Run { own, end, target }) > (1.0 - up) * c.w.own_down)
}

fn slips(c: &Context, pending: &ReactionQuestion) -> Option<bool> {
    let own = ours(c, pending.player)?;
    let attacker = theirs(c, pending.opponent)?;
    let to = pending.square?;
    let board = project_board(
        &c.board,
        &[BoardMove {
            player: own,
            at: to,
        }],
    );
    let moved = board.find(own.id).unwrap_or(own);
    let after = loses_ball_or_falls(
        &board,
        Threatened {
            attacker,
            defender: moved,
        },
        BlockStage::Relocated,
    );
    Some(
        after
            < loses_ball_or_falls(
                &c.board,
                Threatened {
                    attacker,
                    defender: own,
                },
                BlockStage::Declared,
            ),
    )
}

fn on_the_ball(c: &Context, pending: &ReactionQuestion) -> Option<bool> {
    match pending.square {
        Some(target) => pass_run(c, pending, target),
        None => kickoff_run(c, pending),
    }
}

fn bullseye(c: &Context, pending: &ReactionQuestion) -> Option<bool> {
    pending
        .scatter
        .as_ref()
        .map(|scatter| rerolls_scatter(&c.board.game.format, scatter))
}

type Answers = fn(&Context, &ReactionQuestion) -> Option<bool>;

const ANSWERS: [(Skill, Answers); 8] = [
    (Skill::Taunt, taunts),
    (Skill::Shadowing, shadows),
    (Skill::PileDriver, pile_drives),
    (Skill::DumpOff, dumps_off),
    (Skill::HitAndRun, hits_and_runs),
    (Skill::Trickster, slips),
    (Skill::OnTheBall, on_the_ball),
    (Skill::Bullseye, bullseye),
];

#[must_use]
pub fn reaction_answer(c: &Context, pending: &ReactionQuestion) -> Option<bool> {
    let (_, answer) = ANSWERS
        .iter()
        .find(|(skill, _)| skill.word() == pending.skill)?;
    answer(c, pending)
}
