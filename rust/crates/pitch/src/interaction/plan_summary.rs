use alloc::{format, string::String, vec, vec::Vec};

use domain::{
    controllers::pass_controller::{MeasureRangeArgs, measure_range, range_value},
    events::{
        ActionPlan, Event, FinishPick, PlanChoice, PlanOption, PlanRoll, PlanRollKind, PlanStage,
    },
    game::Match,
    kickoff::drive_effects::with_drive_modifiers,
    rolls::required_roll,
    rules::{
        balls::ground_ball,
        roll_preview::{
            BlockPreview, foul_preview, route_roll_name, rush_roll_modifier, team_mate_throw_target,
        },
        throw_teammate::{fails_landing_outright, is_throw_teammate_in_range},
        weather::weather_effects,
    },
    skill::Skill,
    skills::{
        folds::activation_gates,
        movement::{move_allowance, stand_up_cost},
        reroll_arbiter::skill_reroll_available,
        rules::jumping::stand_up_target,
    },
    square::Square,
    state::{
        player::Player,
        words::{Action, Stat, Status},
    },
    validators::block_validator::{AnalyzeBlockArgs, analyze_block},
};

use super::{
    confirmations::{gate_failure_text, gate_need},
    controller::Interaction,
    movement::board_with,
    plan::hail_mary_throw,
    routes::{reroll_sources, route_rerolls, skill_reroll_for},
    state::{FinishKind, PlanFinish},
    throw_needs::{Throw, Throwing},
};

const HAIL_MARY_NOTE: &str = "Never accurate, and it cannot be intercepted.";
const FACINGS: [(FinishPick, &str); 4] = [
    (FinishPick::North, "↗"),
    (FinishPick::East, "↘"),
    (FinishPick::South, "↙"),
    (FinishPick::West, "↖"),
];

struct Ending<'a> {
    game: &'a Match,
    actor: &'a Player,
    finish: PlanFinish,
}

const fn title_of(action: Action) -> &'static str {
    match action {
        Action::Move => "Move",
        Action::Blitz => "Blitz",
        Action::Pass => "Pass",
        Action::Handoff => "Hand-off",
        Action::Foul => "Foul",
        Action::ThrowBomb => "Bomb",
        Action::ThrowTeamMate => "Throw Team-mate",
        Action::Block
        | Action::MultipleBlock
        | Action::Punt
        | Action::SecureBall
        | Action::Special
        | Action::Stab
        | Action::BreatheFire
        | Action::Vomit
        | Action::Gaze
        | Action::Chomp
        | Action::Chainsaw
        | Action::BallAndChain
        | Action::Forgoe => "Plan",
    }
}

fn named(player: &Player) -> String {
    format!("#{} {}", player.card.number, player.name())
}

fn arrow_of(pick: FinishPick) -> Option<&'static str> {
    let known = FACINGS.iter().find(|(facing, _)| *facing == pick);
    known.map(|(_, arrow)| *arrow)
}

fn roll((kind, name): (PlanRollKind, &str), target: i32) -> PlanRoll {
    PlanRoll {
        kind,
        name: name.into(),
        target,
        reroll: None,
    }
}

fn option((pick, label): (FinishPick, &str), name: &str) -> PlanOption {
    PlanOption {
        pick,
        label: label.into(),
        name: name.into(),
    }
}

fn landing_note(mate: &Player) -> String {
    if fails_landing_outright(mate) {
        return "A Prone or Stunned team-mate always lands Prone.".into();
    }
    let agility = mate.stats.get(Stat::Ag);
    let (superb, other) = (required_roll(agility, 0), required_roll(agility, -1));
    format!(
        "Landing {superb}+ after a Superb throw, {other}+ otherwise, 1 worse for each marker where they land."
    )
}

fn pass_choice(actor: &Player, finish: PlanFinish) -> Option<PlanChoice> {
    let from = actor.at.filter(|_| actor.has(Skill::HailMaryPass))?;
    range_value(from, finish.at)?;
    Some(PlanChoice {
        label: "Throw".into(),
        picked: finish.pick,
        options: vec![
            option((FinishPick::Plain, "Pass"), "Pass"),
            option((FinishPick::HailMary, "Hail Mary"), "Hail Mary Pass"),
        ],
    })
}

const fn throwing_of(kind: FinishKind) -> Throwing {
    match kind {
        FinishKind::Handoff => Throwing::Handoff,
        FinishKind::Bomb => Throwing::Bomb,
        FinishKind::Pass | FinishKind::Block | FinishKind::Foul | FinishKind::ThrowTeamMate => {
            Throwing::Pass
        }
    }
}

impl Ending<'_> {
    fn target(&self) -> Option<&Player> {
        self.game.player_at(self.finish.at)
    }

    fn catcher(&self) -> Option<&Player> {
        let target = self.target().filter(|target| target.id != self.actor.id)?;
        let can_catch = if self.finish.kind == FinishKind::Bomb {
            target.has_tackle_zone()
        } else {
            target.team == self.actor.team
        };
        can_catch.then_some(target)
    }

    fn catch_stage(&self, catcher: &Player, target: i32) -> PlanStage {
        let way = if self.finish.kind == FinishKind::Handoff {
            "Hand-off to"
        } else {
            "Caught by"
        };
        let again = "A catch means they throw the bomb again.";
        let notes = (self.finish.kind == FinishKind::Bomb).then(|| again.into());
        PlanStage {
            label: format!("{way} {}", named(catcher)),
            rolls: vec![PlanRoll {
                reroll: skill_reroll_for(self.game, catcher, PlanRollKind::Catch),
                ..roll((PlanRollKind::Catch, "Catch"), target)
            }],
            notes: notes.into_iter().collect(),
        }
    }

    fn throw_stages(&self) -> Vec<PlanStage> {
        let throwing = throwing_of(self.finish.kind);
        let throw = Throw {
            game: self.game,
            passer: self.actor,
            receiver: self.catcher(),
            square: self.finish.at,
            throwing,
            pick: self.finish.pick,
        };
        let needs = throw.needs();
        let own = skill_reroll_for(self.game, self.actor, PlanRollKind::Pass);
        let flight = (throwing != Throwing::Handoff).then(|| PlanStage {
            label: "Throw".into(),
            rolls: vec![PlanRoll {
                reroll: own.filter(|_| throwing != Throwing::Bomb),
                ..roll((PlanRollKind::Pass, needs.name()), needs.pass)
            }],
            notes: if needs.is_hail_mary {
                vec![HAIL_MARY_NOTE.into()]
            } else {
                throw.interceptions().lines
            },
        });
        let caught = throw.receiver.zip(needs.catch);
        let caught = caught.map(|(catcher, target)| self.catch_stage(catcher, target));
        flight.into_iter().chain(caught).collect()
    }

    fn block_stage(&self, target: &Player, movement: i32) -> PlanStage {
        let (game, actor) = (self.game, self.actor);
        let players = board_with(game, actor);
        let args = AnalyzeBlockArgs {
            attacker: actor,
            defender: target,
            all_players: &players,
            active_team: game.active_team,
        };
        let preview = BlockPreview {
            analysis: &analyze_block(&game.format, &args),
            attacker: actor,
            defender: target,
            viewer: actor.team,
        };
        let needs_rush = movement + 1 > actor.stats.get(Stat::Ma);
        let rush = required_roll(
            game.format.rules.rush_target,
            rush_roll_modifier(game, actor),
        );
        let rush = needs_rush.then(|| PlanRoll {
            reroll: skill_reroll_for(game, actor, PlanRollKind::Rush),
            ..roll((PlanRollKind::Rush, "Rush"), rush)
        });
        PlanStage {
            label: format!("Block {}", named(target)),
            rolls: rush.into_iter().collect(),
            notes: preview.lines(game),
        }
    }

    fn foul_stage(&self, target: &Player) -> PlanStage {
        let players = board_with(self.game, self.actor);
        let foul = foul_preview(self.game, (self.actor, target), &players);
        let name = if foul.analysis.offensive_assists.is_empty() {
            "Armour"
        } else {
            "Armour, all assists"
        };
        PlanStage {
            label: format!("Foul {}", named(target)),
            rolls: vec![roll((PlanRollKind::Armour, name), foul.target)],
            notes: foul.lines.into_iter().skip(1).collect(),
        }
    }

    fn pass_refusal(&self) -> Option<String> {
        let from = self.actor.at?;
        let is_hail_mary = hail_mary_throw(self.actor, self.finish.at, self.finish.pick);
        if !is_hail_mary && range_value(from, self.finish.at).is_none() {
            return Some("The target is out of range from the end of the route.".into());
        }
        let args = MeasureRangeArgs {
            from,
            to: self.finish.at,
            hail_mary: is_hail_mary,
        };
        let kind = measure_range(&self.game.format, args).kind;
        let weather = self.game.weather;
        let is_allowed = weather_effects(weather).pass_types.contains(&kind);
        (!is_allowed).then(|| format!("{weather} rules out a {kind}."))
    }
}

impl Interaction {
    fn gate_stage(&self, game: &Match, mover: &Player) -> Option<PlanStage> {
        let undeclared = self.undeclared.get()?;
        let mates: Vec<&Player> = game.teammates_of(mover.id).collect();
        let gates = activation_gates(mover, undeclared.action, &mates);
        let rolls = gates
            .iter()
            .map(|gate| roll((PlanRollKind::Gate, gate.skill.word()), gate_need(gate)));
        let notes = gates.iter().map(|gate| gate_failure_text(gate.on_fail));
        (!gates.is_empty()).then(|| PlanStage {
            label: "Before acting".into(),
            rolls: rolls.collect(),
            notes: notes.map(String::from).collect(),
        })
    }

    fn stand_stage(&self, game: &Match, mover: &Player) -> Option<PlanStage> {
        let rises = !self.waypoints.borrow().is_empty() || self.current_finish().is_some();
        if !mover.is(Status::Prone) || !rises {
            return None;
        }
        let target = game
            .find(mover.id)
            .and_then(|riser| stand_up_target(game, riser));
        let cost = format!("Uses {} movement.", stand_up_cost(mover));
        let rolls = target.map(|target| roll((PlanRollKind::StandUp, "Stand up"), target));
        Some(PlanStage {
            label: "Stand up".into(),
            notes: rolls.is_none().then_some(cost).into_iter().collect(),
            rolls: rolls.into_iter().collect(),
        })
    }

    fn route_stage(&self, game: &Match, player: &Player) -> Option<PlanStage> {
        let squares = self.squares_planned();
        if squares == 0 {
            return None;
        }
        let word = if squares == 1 { "square" } else { "squares" };
        let rolls = route_rerolls(game, player, &self.waypoints.borrow());
        let rolls = rolls.into_iter().map(|risk| PlanRoll {
            reroll: risk.reroll,
            ..roll((risk.kind.into(), route_roll_name(risk.kind)), risk.target)
        });
        Some(PlanStage {
            label: format!("Move {squares} {word}"),
            rolls: rolls.collect(),
            notes: Vec::new(),
        })
    }

    fn does_kick(&self) -> bool {
        self.mode.get() == Some(Action::ThrowTeamMate)
            && self.kicker.get().is_some()
            && self.kicker.get() == self.selected.get()
    }

    fn picked_mate<'a>(&self, game: &'a Match) -> Option<&'a Player> {
        self.team_mate.get().and_then(|mate| game.find(mate))
    }

    fn flight_notes(&self, mate: &Player, pick: FinishPick) -> Vec<String> {
        let fumble = "A fumble takes them off the pitch with an Injury roll.";
        let swoop = arrow_of(pick).map(|arrow| {
            format!("Swoops D6 squares {arrow} instead of scattering, and may re-roll the landing.")
        });
        let fumble = self.does_kick().then(|| fumble.into());
        fumble
            .into_iter()
            .chain(swoop)
            .chain([landing_note(mate)])
            .collect()
    }

    fn team_mate_stage(&self, ending: &Ending) -> Option<PlanStage> {
        let (game, actor) = (ending.game, ending.actor);
        let (mate, from) = self.picked_mate(game).zip(actor.at)?;
        let args = MeasureRangeArgs {
            from,
            to: ending.finish.at,
            hail_mary: false,
        };
        let range = measure_range(&game.format, args);
        let opponents: Vec<&Player> = game.opponents_of(actor.team).collect();
        let target = team_mate_throw_target(game, (actor, range), &opponents);
        let way = if self.does_kick() { "Kick" } else { "Throw" };
        Some(PlanStage {
            label: format!("{way} {}", named(mate)),
            rolls: vec![roll((PlanRollKind::Throw, range.kind.word()), target)],
            notes: self.flight_notes(mate, ending.finish.pick),
        })
    }

    fn finish_stages(&self, ending: &Ending) -> Vec<PlanStage> {
        let movement = self.movement_after_route(ending.game, ending.actor);
        let target = ending.target();
        let stage = match ending.finish.kind {
            FinishKind::Pass | FinishKind::Handoff | FinishKind::Bomb => {
                return ending.throw_stages();
            }
            FinishKind::Block => target.map(|target| ending.block_stage(target, movement)),
            FinishKind::Foul => target.map(|target| ending.foul_stage(target)),
            FinishKind::ThrowTeamMate => self.team_mate_stage(ending),
        };
        stage.into_iter().collect()
    }

    fn landing_choice(&self, game: &Match, finish: PlanFinish) -> Option<PlanChoice> {
        self.picked_mate(game)
            .filter(|mate| mate.has(Skill::Swoop))?;
        let facings = FACINGS.map(|(pick, arrow)| {
            let name = format!("Swoop {pick}");
            option((pick, arrow), &name)
        });
        let plain = option((FinishPick::Plain, "Scatter"), "Scatter");
        Some(PlanChoice {
            label: "Landing".into(),
            picked: finish.pick,
            options: [plain].into_iter().chain(facings).collect(),
        })
    }

    fn finish_choice(&self, ending: &Ending) -> Option<PlanChoice> {
        match ending.finish.kind {
            FinishKind::Pass => pass_choice(ending.actor, ending.finish),
            FinishKind::ThrowTeamMate => self.landing_choice(ending.game, ending.finish),
            FinishKind::Handoff | FinishKind::Bomb | FinishKind::Block | FinishKind::Foul => None,
        }
    }

    fn ends_with_ball(&self, game: &Match) -> bool {
        let from = self.selected.get().and_then(|player| game.find(player)?.at);
        let Some((ball, from)) = ground_ball(game).zip(from) else {
            return false;
        };
        let is_on_the_way = |ball: Square| {
            let route = self.waypoints.borrow();
            route.iter().any(|step| step.square == ball)
        };
        from == ball || (game.player_at(ball).is_none() && is_on_the_way(ball))
    }

    fn mate_throw_refusal(&self, ending: &Ending) -> Option<String> {
        let (game, from) = (ending.game, ending.actor.at);
        let mate = self.picked_mate(game).and_then(|mate| mate.at);
        if from
            .zip(mate)
            .is_none_or(|(from, at)| from.distance(at) > 1)
        {
            return Some("The route has to end next to the team-mate.".into());
        }
        let aim = ending.finish.at;
        let is_near = from.is_some_and(|from| is_throw_teammate_in_range(&game.format, from, aim));
        let refusal = "The aim is out of Quick or Short range from the end of the route.";
        (!is_near).then(|| refusal.into())
    }

    fn blocked_reason(&self, ending: &Ending) -> Option<String> {
        let Ending {
            game,
            actor,
            finish,
        } = *ending;
        let is_beside = actor.at.is_some_and(|from| from.is_beside(finish.at));
        if finish.kind.needs_contact() && !is_beside {
            return Some("The route has to end next to the target.".into());
        }
        let is_spent = self.movement_after_route(game, actor) + 1 > move_allowance(actor);
        if finish.kind == FinishKind::Block && is_spent {
            return Some("No movement left to make the block. Shorten the route.".into());
        }
        let gives_ball = matches!(finish.kind, FinishKind::Pass | FinishKind::Handoff);
        if gives_ball && !self.ends_with_ball(game) {
            return Some("They need the ball first. Route them over it.".into());
        }
        match finish.kind {
            FinishKind::ThrowTeamMate => self.mate_throw_refusal(ending),
            FinishKind::Pass => ending.pass_refusal(),
            FinishKind::Handoff | FinishKind::Bomb | FinishKind::Block | FinishKind::Foul => None,
        }
    }

    pub(super) fn plan_problem(&self) -> Option<String> {
        let game = self.show.live();
        let player = game.find(self.selected.get()?)?;
        let actor = self.planned_actor(&with_drive_modifiers(&game, player));
        self.blocked_reason(&Ending {
            game: &game,
            actor: &actor,
            finish: self.current_finish()?,
        })
    }

    fn plan_title(&self) -> &'static str {
        if self.does_kick() {
            return "Kick Team-mate";
        }
        let undeclared = self.undeclared.get().map(|undeclared| undeclared.action);
        let action = undeclared.or(self.mode.get());
        title_of(action.unwrap_or(Action::Move))
    }

    fn build_plan(&self, game: &Match) -> Option<ActionPlan> {
        let player = game.find(self.selected.get()?)?;
        let finish = self.current_finish();
        let squares = self.squares_planned();
        if self.undeclared.get().is_none() && squares == 0 && finish.is_none() {
            return None;
        }
        let mover = with_drive_modifiers(game, player);
        let actor = self.planned_actor(&mover);
        let ending = finish.map(|finish| Ending {
            game,
            actor: &actor,
            finish,
        });
        let before = [
            self.gate_stage(game, &mover),
            self.stand_stage(game, &mover),
            self.route_stage(game, player),
        ];
        let last = ending.as_ref().map(|ending| self.finish_stages(ending));
        let stages: Vec<PlanStage> = before
            .into_iter()
            .flatten()
            .chain(last.into_iter().flatten())
            .collect();
        let kinds = stages.iter().flat_map(|stage| &stage.rolls);
        let mut rerolls = reroll_sources(game, &mover, kinds.map(|roll| roll.kind));
        rerolls.extend(ending.as_ref().and_then(receiver_catch_reroll));
        Some(ActionPlan {
            title: self.plan_title().into(),
            squares,
            stages,
            rerolls,
            blocked: ending
                .as_ref()
                .and_then(|ending| self.blocked_reason(ending)),
            choice: ending
                .as_ref()
                .and_then(|ending| self.finish_choice(ending)),
        })
    }

    pub(super) fn publish_plan(&self) {
        self.sync_steps();
        let plan = self.build_plan(&self.show.live());
        self.show.tell(&Event::ActionPlan(plan));
    }
}

fn receiver_catch_reroll(ending: &Ending) -> Option<String> {
    let gives_ball = matches!(ending.finish.kind, FinishKind::Pass | FinishKind::Handoff);
    let receiver = ending.target().filter(|_| gives_ball)?;
    let is_ready = receiver.team == ending.actor.team
        && receiver.has(Skill::Catch)
        && skill_reroll_available(ending.game, receiver.id, Skill::Catch);
    is_ready.then(|| format!("Catch (#{})", receiver.card.number))
}
