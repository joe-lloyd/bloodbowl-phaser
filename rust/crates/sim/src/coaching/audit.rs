use std::collections::BTreeMap;

use domain::{
    commands::Command,
    game::Match,
    ids::{PlayerId, TeamId},
    rules::{
        pitch_squares::{is_on_pitch, obstacle_kind_at},
        team_rerolls::team_rerolls_left,
    },
    skill::Skill,
    square::Square,
    state::{
        player::Player,
        team::Team,
        words::{Action, Phase, Status},
    },
    table::Table,
};

#[derive(Default)]
pub(super) struct Audit {
    blocks: Table<PlayerId, i32>,
    passing: Option<(TeamId, usize)>,
}

pub(super) type Issues = Vec<(&'static str, String)>;

fn placed(p: &Player, at: Square) -> String {
    format!(
        "{} ({}) at ({},{})",
        p.card.key, p.card.position, at.x, at.y
    )
}

fn check_square(game: &Match, spot: (&Player, Square), issues: &mut Issues) {
    let (p, at) = spot;
    if !is_on_pitch(&game.format, at) {
        issues.push((
            "player-in-bounds",
            format!("{} is off the pitch grid", placed(p, at)),
        ));
    }
    if obstacle_kind_at(&game.format, at).is_some() {
        issues.push((
            "player-off-obstacles",
            format!("{} stands on an obstacle", placed(p, at)),
        ));
    }
    if game.pending.is_none()
        && !matches!(p.status, Status::Active | Status::Prone | Status::Stunned)
    {
        issues.push((
            "on-pitch-status",
            format!(
                "{} is on the pitch with status {}",
                placed(p, at),
                p.status.word()
            ),
        ));
    }
}

fn squares(game: &Match, issues: &mut Issues) {
    let mut occupied = BTreeMap::new();
    for player in game.everyone() {
        let Some(at) = player.at else { continue };
        if let Some(other) = occupied.insert(at, &player.card.key) {
            issues.push((
                "one-player-per-square",
                format!("{} shares a square with {other}", placed(player, at)),
            ));
        }
        check_square(game, (player, at), issues);
    }
    if game.phase == Phase::Play && game.pending.is_none() {
        for p in game
            .everyone()
            .filter(|p| p.at.is_none() && matches!(p.status, Status::Prone | Status::Stunned))
        {
            issues.push((
                "off-pitch-status",
                format!("{} is off the pitch but {}", p.card.key, p.status.word()),
            ));
        }
    }
}

fn team_size(game: &Match, team: &Team, issues: &mut Issues) {
    let swarmed = game
        .setup
        .as_ref()
        .and_then(|setup| setup.swarming.as_ref())
        .and_then(|swarm| swarm.teams.get(team.id))
        .map_or(0, |side| side.roll);
    let count = game.squad(team.id).filter(|p| p.at.is_some()).count();
    let limit = game.format.rules.setup.max_on_pitch.saturating_add(swarmed);
    if count > usize::try_from(limit).unwrap_or_default() {
        issues.push((
            "seven-a-side",
            format!("{} has {count} players on the pitch", team.name()),
        ));
    }
    let left = team_rerolls_left(game, team);
    if left < 0 {
        issues.push((
            "rerolls-non-negative",
            format!("{} has {left} re-rolls", team.name()),
        ));
    }
}

fn teams(before: &Match, game: &Match, issues: &mut Issues) {
    for team in &game.teams {
        team_size(game, team, issues);
        let old = before.score.count(team.id);
        let now = game.score.count(team.id);
        if now < old {
            issues.push((
                "score-monotonic",
                format!("{}'s score fell from {old} to {now}", team.name()),
            ));
        }
        if now > old.saturating_add(1) {
            issues.push((
                "one-touchdown-per-command",
                format!("{}'s score jumped from {old} to {now}", team.name()),
            ));
        }
    }
}

fn balls(game: &Match, issues: &mut Issues) {
    let main = game.balls.first().and_then(|b| b.at);
    if let Some(at) = main.filter(|&square| !is_on_pitch(&game.format, square)) {
        issues.push(("ball-in-bounds", format!("ball at ({},{})", at.x, at.y)));
    }
    if game.phase != Phase::Play || game.pending.is_some() {
        return;
    }
    for at in game.balls.iter().filter_map(|b| b.at) {
        if let Some(p) = game.player_at(at).filter(|p| !p.is(Status::Active)) {
            issues.push((
                "downed-player-holds-ball",
                format!("{} is {} with the ball", placed(p, at), p.status.word()),
            ));
        }
    }
}

fn turns(before: &Match, game: &Match, issues: &mut Issues) {
    let owner = game.active.as_ref().and_then(|a| game.find(a.player));
    if let Some(p) = owner.filter(|p| game.phase == Phase::Play && Some(p.team) != game.active_team)
    {
        let side = game
            .active_team
            .and_then(|id| game.find_team(id))
            .map_or("null", |team| team.card.key.as_ref());
        issues.push((
            "active-player-on-active-team",
            format!(
                "{} is still the active player during {side}'s turn",
                p.card.key
            ),
        ));
    }
    let max = game.format.rules.turns_per_half;
    if game.turn.number > max {
        issues.push((
            "turn-limit",
            format!("turn {} exceeds {max} per half", game.turn.number),
        ));
    }
    if before.turn.is_half2 && !game.turn.is_half2 && game.phase != Phase::GameOver {
        issues.push((
            "half-monotonic",
            "the match went from the second half back to the first".into(),
        ));
    }
}

fn movement(before: &Match, game: &Match, issues: &mut Issues) {
    for p in game.everyone() {
        let used = game.turn.movement_used.count(p.id);
        if used <= before.turn.movement_used.count(p.id) {
            continue;
        }
        let mover = before.find(p.id).unwrap_or(p);
        let allowance = i32::from(mover.stats.ma) + if mover.has(Skill::Sprint) { 3 } else { 2 };
        if used > allowance {
            issues.push((
                "movement-allowance",
                format!(
                    "{} has moved {used} squares, allowance {allowance}",
                    p.card.key
                ),
            ));
        }
    }
}

fn started_pass(before: &Match, command: &Command) -> Option<(TeamId, usize)> {
    let passer = if let Command::Pass(pass) = command {
        pass.player
    } else if let Command::Handoff(pass) = command {
        pass.player
    } else {
        return None;
    };
    let at = before.find(passer)?.at;
    let ball = before
        .balls
        .iter()
        .position(|b| b.at == at)
        .unwrap_or_default();
    Some((before.active_team?, ball))
}

fn loose_pass(game: &Match, (side, ball): (TeamId, usize), command: &Command) -> Option<String> {
    if game.phase != Phase::Play || game.active_team != Some(side) {
        return None;
    }
    let holder = game
        .balls
        .get(ball)
        .and_then(|b| b.at)
        .and_then(|at| game.player_at(at))
        .filter(|p| p.is(Status::Active));
    if holder.is_some_and(|p| p.team == side) {
        return None;
    }
    let name = &game.find_team(side)?.card.key;
    let where_now = holder.map_or_else(
        || String::from("loose"),
        |p| format!("held by {}", p.card.key),
    );
    Some(format!(
        "after a {} by {name} the ball is {where_now} and it is still {name}'s turn",
        command.word()
    ))
}

impl Audit {
    fn blitz(&mut self, before: &Match, command: &Command) -> Option<String> {
        if let Command::DeclareAction(declared) = command {
            self.blocks.remove(declared.player);
        }
        let Command::Block(block) = command else {
            return None;
        };
        if before.active.as_ref()?.action != Some(Action::Blitz) {
            return None;
        }
        self.blocks.add(block.attacker, 1);
        let count = self.blocks.count(block.attacker);
        let key = &before.find(block.attacker)?.card.key;
        (count > 1).then(|| format!("{key} made block {count} in one Blitz"))
    }

    pub(super) fn observe(
        &mut self,
        (before, game): (&Match, &Match),
        command: &Command,
    ) -> Issues {
        let mut issues = Vec::new();
        squares(game, &mut issues);
        teams(before, game, &mut issues);
        balls(game, &mut issues);
        turns(before, game, &mut issues);
        if let Some(problem) = self.blitz(before, command) {
            issues.push(("one-block-per-blitz", problem));
        }
        self.passing = started_pass(before, command).or(self.passing);
        if game.pending.is_none()
            && let Some(problem) = self
                .passing
                .take()
                .and_then(|pass| loose_pass(game, pass, command))
        {
            issues.push(("uncaught-pass-is-turnover", problem));
        }
        movement(before, game, &mut issues);
        issues
    }
}
