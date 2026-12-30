use std::{
    path::{Path, PathBuf},
    process::ExitCode,
    rc::Rc,
};

use boundary::{canonical, fnv1a, library, read_probes, read_recording};
use coach::{
    activation_context::{
        Context, ContextArgs, best_reach, context, crowd, for_activation, score_chance_of, threats,
    },
    available::{Available, ListedActions},
    block_assists::{Contact, Placed, block_strengths},
    block_dice::Face,
    block_strength::{BlockStage, projected_block},
    board::{
        BallView, Board, FieldPlayer, distance, neighbours, read_board, sideline_gap, to_goal,
    },
    chance::{RollKind, RollTarget, Sequence, Stage, dodge_out, sequence_outcome},
    desk::Desk,
    frenzy::frenzy_price,
    injuries::{armour_hit, casualty_chance, fall_casualty_chance, knockdown_points},
    interception::not_intercepted,
    late_reach::{can_still_score, opponent_can_score},
    pass_range::pass_range,
    player_worth::{Hold, Use, half_worth, hold_worth, lasting_worth, loss_scale},
    route_rules::Pickup,
    routes::{Route, Routes, Terms, moves_left, routes_for, squares_before_dice},
    set_piece_rolls::{PassCard, catch_roll_for},
    squads::{HalvesLeft, gone_worth},
    weights::DEFAULT_WEIGHTS,
    wrestle::{Matchup, chooser_faces},
};
use domain::{
    commands::Command,
    engine::Engine,
    game::Match,
    ids::TeamId,
    json::{Json, Record},
    restore::{Rulebook, restore},
    service::CALLS,
    square::Square,
    state::{player::Player, words::Action},
    wire::Wire as _,
};

use crate::replay::{differences, say};

fn bits(value: f64) -> String {
    format!("{:016x}", (value + 0.0).to_bits())
}

fn all_bits(values: &[f64]) -> String {
    values
        .iter()
        .copied()
        .map(bits)
        .collect::<Vec<_>>()
        .join(" ")
}

fn text(value: impl Into<String>) -> Json {
    Json::Text(value.into())
}

fn list<T: Into<String>>(values: impl IntoIterator<Item = T>) -> Json {
    Json::List(values.into_iter().map(text).collect())
}

fn record<const N: usize>(fields: [(&str, Json); N]) -> Json {
    Json::Record(Record::from(
        fields.map(|(name, value)| (name.to_owned(), value)),
    ))
}

fn at_text(at: Square) -> String {
    format!("{},{}", at.x, at.y)
}

fn key_of(player: &Player) -> String {
    player.card.key.to_string()
}

fn whole(count: impl TryInto<i64>) -> String {
    count
        .try_into()
        .map_or_else(|_| String::new(), |count: i64| count.to_string())
}

fn roll_text(roll: &RollTarget) -> String {
    let own = format!(
        "{} {} {}",
        roll.kind.word(),
        roll.target,
        u8::from(roll.no_skill_reroll)
    );
    let check = roll.movement.map(|check| {
        format!(
            " {} {}",
            all_bits(&[check.grip, check.clear]),
            u8::from(check.steady)
        )
    });
    own + &check.unwrap_or_default()
}

fn route_text(route: &Route) -> String {
    let path: Vec<String> = route.path().into_iter().map(at_text).collect();
    let own = [
        at_text(route.to),
        route.squares.to_string(),
        bits(route.chance()),
        bits(route.stopped()),
        whole(squares_before_dice(route)),
        path.join(" "),
    ];
    own.into_iter()
        .chain(route.rolls().iter().map(roll_text))
        .collect::<Vec<_>>()
        .join("|")
}

fn route_texts(routes: &Routes) -> Json {
    list(routes.iter().map(route_text))
}

fn ball_text(ball: &BallView) -> String {
    match ball {
        BallView::None { .. } => "none".to_owned(),
        BallView::Loose { at, .. } => format!("loose {} ", at_text(*at)),
        BallView::Carried { at, carrier, .. } => {
            format!("carried {} {}", at_text(*at), key_of(carrier))
        }
    }
}

fn joined(values: impl IntoIterator<Item = i32>) -> Json {
    text(
        values
            .into_iter()
            .map(|value| value.to_string())
            .collect::<Vec<_>>()
            .join(" "),
    )
}

fn board_probe(board: &Board) -> Json {
    record([
        ("balls", list(board.balls.iter().map(ball_text))),
        (
            "clock",
            joined([
                board.rerolls,
                board.turns_left,
                board.opponent_turns_left,
                i32::from(board.half2),
            ]),
        ),
        ("lead", text(bits(board.lead))),
        (
            "marks",
            joined(
                board
                    .everyone()
                    .iter()
                    .map(|player| board.marks_at(player.at)),
            ),
        ),
        (
            "gaps",
            joined(
                board
                    .everyone()
                    .iter()
                    .map(|player| sideline_gap(board, player.at)),
            ),
        ),
        ("late", joined([i32::from(opponent_can_score(board))])),
    ])
}

fn joint_chance(c: &Context, player: &FieldPlayer, routes: &Routes) -> [f64; 2] {
    let all: Vec<&Route> = routes.iter().collect();
    let (Some(middle), Some(last)) = (all.get(all.len() / 2), all.last()) else {
        return [0.0, 0.0];
    };
    let pass = RollTarget {
        holds: 1.0 / 6.0,
        strays: 1.0 / 12.0,
        ..RollTarget::of(RollKind::Pass, 4)
    };
    let later: Vec<RollTarget> = [pass].into_iter().chain(last.rolls()).collect();
    let stages = [
        Stage {
            player,
            rolls: &middle.rolls(),
        },
        Stage {
            player,
            rolls: &later,
        },
    ];
    let outcome = sequence_outcome(
        Sequence {
            stages: &stages,
            team_reroll: c.team_reroll,
        },
        |_, _| true,
    );
    [outcome.success, outcome.held]
}

fn runner_probe(c: &Context, player: &FieldPlayer) -> Json {
    let board = &*c.board;
    let fresh = for_activation(c, player, 3.0);
    let routes = c.routes(player);
    let moves = moves_left(board, player, 0);
    let [success, held] = joint_chance(c, player, &routes);
    let numbers = [
        score_chance_of(c, player),
        best_reach(&fresh, player),
        fresh.turnover,
        half_worth(c.valuer(), player),
        lasting_worth(c.valuer(), player),
        dodge_out(player),
        fall_casualty_chance(&board.game.format, player),
        success,
        held,
    ];
    let securing = routes_for(
        board,
        player,
        Terms {
            pickup: Pickup::Securing,
            extra_used: 2,
        },
    );
    record([
        ("moves", joined([moves.normal, moves.rushes])),
        ("plain", route_texts(&c.plain_routes(player))),
        (
            "reroll",
            list(
                routes
                    .iter()
                    .map(|route| all_bits(&[route.chance(), route.stopped()])),
            ),
        ),
        ("securing", route_texts(&securing)),
        ("numbers", list(numbers.map(bits))),
        (
            "counts",
            joined([
                threats(board, player.at),
                crowd(board, player.at),
                catch_roll_for(board, player, PassCard::None),
            ]),
        ),
    ])
}

fn face_text(face: &Face) -> String {
    let down = u8::from(face.is_attacker_down);
    format!(
        "{} {down} {}",
        all_bits(&[face.rank, face.knockdown]),
        bits(face.strip)
    )
}

fn strengths_of(board: &Board, attacker: &FieldPlayer, defender: &FieldPlayer) -> Json {
    let strengths = block_strengths(
        board,
        Contact {
            attacker: Placed {
                player: attacker,
                at: attacker.at,
            },
            defender: Placed {
                player: defender,
                at: defender.at,
            },
            active_team: board.us,
        },
    );
    joined([strengths.attacker_st, strengths.defender_st])
}

fn contact_probe(c: &Context, attacker: &FieldPlayer, defender: &FieldPlayer) -> Json {
    let board = &*c.board;
    let format = &board.game.format;
    let odds = |is_blitz, stage| {
        let odds = projected_block(
            board,
            &Matchup {
                is_blitz,
                ..Matchup::of(attacker, defender)
            },
            stage,
        );
        all_bits(&[odds.knockdown, odds.strip, odds.attacker_down])
    };
    let faces = chooser_faces(board, &Matchup::of(attacker, defender));
    let price = frenzy_price((board, &c.w), attacker.id, defender);
    let hit = armour_hit(format, defender, 1);
    let hurt = [
        casualty_chance(format, attacker, defender),
        knockdown_points(format, attacker, defender),
        hit.breaks,
        hit.casualty,
    ];
    record([
        (
            "pair",
            text(format!("{} {}", key_of(attacker), key_of(defender))),
        ),
        (
            "odds",
            list([
                odds(false, BlockStage::Declared),
                odds(true, BlockStage::Declared),
                odds(false, BlockStage::Relocated),
            ]),
        ),
        ("strengths", strengths_of(board, attacker, defender)),
        (
            "faces",
            list(
                [
                    faces.pow,
                    faces.pow_dodge,
                    faces.push,
                    faces.both_down,
                    faces.skull,
                ]
                .iter()
                .map(face_text),
            ),
        ),
        (
            "frenzy",
            list(neighbours(format, defender.at).map(|at| bits(price.at(at)))),
        ),
        ("hurt", list(hurt.map(bits))),
    ])
}

fn contacts_probe(c: &Context) -> Json {
    let everyone = c.board.everyone();
    let pairs = everyone
        .iter()
        .flat_map(|attacker| everyone.iter().map(move |defender| (attacker, defender)));
    let near = pairs.filter(|(attacker, defender)| distance(attacker.at, defender.at) == 1);
    Json::List(
        near.map(|(attacker, defender)| contact_probe(c, attacker, defender))
            .collect(),
    )
}

fn throws_probe(board: &Board) -> Json {
    let throw = |thrower: &FieldPlayer, to: Square| {
        let range = pass_range(&board.game.format, thrower.at, to);
        let range = range.map_or_else(
            || "far".to_owned(),
            |range| format!("{} {}", range.kind, range.modifier),
        );
        format!("{} {range}", bits(not_intercepted(board, thrower, to)))
    };
    let all = |thrower: &FieldPlayer| {
        let others = board
            .everyone()
            .iter()
            .filter(|other| other.id != thrower.id);
        list(others.map(|other| throw(thrower, other.at)))
    };
    Json::List(board.ours().iter().map(all).collect())
}

fn later_uses(board: &Board) -> Vec<Use> {
    let use_of = |(count, player): (i32, &FieldPlayer)| Use {
        worth: f64::from(to_goal(board, player.at)),
        rate: 0.05 * f64::from(count),
    };
    (1..).zip(board.theirs()).map(use_of).collect()
}

fn team_text(c: &Context, team: TeamId) -> String {
    let left = HalvesLeft {
        this_half: 0.5,
        next_half: 1.0,
    };
    all_bits(&[
        loss_scale(c.valuer(), team),
        gone_worth(c.board.game, team, left),
    ])
}

fn probe(m: &Match, team: TeamId, desk: &Rc<Desk>) -> Json {
    let board = Rc::new(read_board(m, team, desk));
    let mut listed = ListedActions::default();
    for player in board.ours() {
        listed.add(player.id, Action::Move);
        listed.add(player.id, Action::Pass);
    }
    let available = Available::from(listed);
    let is_open = can_still_score(&board, &available);
    let args = ContextArgs {
        board: Rc::clone(&board),
        w: Rc::new(DEFAULT_WEIGHTS),
        available,
        skill_plans: true,
    };
    let c = context(args);
    let runners = board
        .ours()
        .iter()
        .map(|player| (key_of(player), runner_probe(&c, player)));
    let removals = board.theirs().iter().map(|player| c.removal(player));
    let teams = [team]
        .into_iter()
        .chain(board.rivals.iter().map(|seat| seat.team));
    let hold = Hold {
        now: 5.0,
        later: &later_uses(&board),
        turns: 3.0,
        held: 2,
    };
    record([
        ("board", board_probe(&board)),
        (
            "context",
            list([c.urgency, c.casualty, c.turnover].map(bits)),
        ),
        (
            "goal",
            text(format!(
                "{} {}",
                format!("{:?}", c.goal).to_lowercase(),
                u8::from(is_open)
            )),
        ),
        ("runners", Json::Record(runners.collect())),
        ("contacts", contacts_probe(&c)),
        ("throws", throws_probe(&board)),
        (
            "removals",
            list(removals.map(|removal| all_bits(&[removal.scorer, removal.stopper]))),
        ),
        ("teams", list(teams.map(|team| team_text(&c, team)))),
        ("hold", text(bits(hold_worth(hold)))),
    ])
}

fn compare(folder: &Path, file: &Path) -> Result<usize, String> {
    let recording = read_recording(file)?;
    let probes = read_probes(&folder.join(file.file_name().unwrap_or_default()))?;
    let game = restore(
        &recording.save,
        Rulebook {
            calls: &CALLS,
            library: library(),
        },
    )?;
    let mut engine = Engine::new(game);
    let desk = Rc::new(Desk::default());
    for (place, step) in recording.steps.iter().enumerate() {
        let asked = step
            .decision
            .as_ref()
            .zip(probes.iter().find(|probe| probe.at == place));
        if let Some((decision, wanted)) = asked {
            let m = &engine.game;
            let team = m
                .teams
                .iter()
                .find(|team| *team.card.key == *decision.team)
                .map(|team| team.id);
            let found = probe(m, team.ok_or("the recording names no such team")?, &desk);
            if fnv1a(&canonical(&found)) != wanted.sum {
                return Err(format!(
                    "command {place}: {}",
                    differences("probe", wanted.probe.as_ref(), &found)
                ));
            }
        }
        engine.execute(&Command::from_json(&step.command, &engine.game.names())?);
    }
    Ok(probes.len())
}

fn report(folder: &Path, file: &Path) -> bool {
    let name = file
        .file_stem()
        .map_or_default(|name| name.to_string_lossy().into_owned());
    let result = compare(folder, file);
    match &result {
        Ok(count) => say(&format!("same {name}: {count} boards")),
        Err(what) => say(&format!("DIFFERENT {name}: {what}")),
    }
    result.is_ok()
}

pub(crate) fn compare_all(folder: &Path, files: &[PathBuf]) -> ExitCode {
    let same = files.iter().filter(|file| report(folder, file)).count();
    say(&format!("{same} of {} matches read the same", files.len()));
    if same == files.len() {
        ExitCode::SUCCESS
    } else {
        ExitCode::FAILURE
    }
}
