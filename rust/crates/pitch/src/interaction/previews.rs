use alloc::vec::Vec;

use domain::{
    controllers::pass_controller::{
        CheckInterceptionsArgs, MeasureRangeArgs, PassRange, PassType, check_interceptions,
        get_all_ranges, get_interception_squares, measure_range,
    },
    events::{
        Event, FinishPick, PlanRollKind, PreviewLine, PromptRoll, PromptRollType, RollLine, StepId,
        StepPrompt,
    },
    game::Match,
    ids::PlayerId,
    rules::{
        handoff::legal_handoff_targets,
        jump::RouteStep,
        roll_preview::{BlockPreview, foul_preview},
        throw_teammate::is_throw_teammate_in_range,
        weather::weather_effects,
    },
    square::Square,
    state::{player::Player, words::Action},
    validators::block_validator::{AnalyzeBlockArgs, analyze_block},
};

use super::{
    controller::Interaction,
    movement::board_with,
    ownership::{is_downed, is_standing_opponent},
    plan::hail_mary_throw,
    routes::{route_rerolls, skill_reroll_for},
    target_preview::TargetLines,
    throw_needs::{Interceptions, Throw, Throwing},
};
use crate::ground::{Focus, JumpFan, JumpLanding, Layer, RouteRoll};

const FOUL_TARGET: u32 = 0x00ff_0000;
const HARDEST_ROLL: i32 = 6;
const TEAM_MATE_RANGES: [PassType; 2] = [PassType::QuickPass, PassType::ShortPass];

struct Aim<'a> {
    game: &'a Match,
    actor: &'a Player,
    target: &'a Player,
    from: Square,
    square: Square,
}

#[derive(Default)]
struct Preview {
    lines: Option<TargetLines>,
    aim: Option<StepPrompt>,
}

fn squares_of(game: &Match, players: &[PlayerId]) -> Vec<Square> {
    let square = |player: &PlayerId| game.find(*player)?.at;
    players.iter().filter_map(square).collect()
}

fn texts(lines: Vec<alloc::string::String>) -> Vec<PreviewLine> {
    lines.into_iter().map(PreviewLine::Text).collect()
}

const fn prompt(kind: PromptRollType, target: i32) -> PromptRoll {
    PromptRoll { kind, target }
}

impl Interaction {
    fn planned_player(&self, game: &Match) -> Option<Player> {
        let player = game.find(self.selected.get()?)?;
        Some(self.planned_actor(player))
    }

    fn keep_route(&self) {
        if self.waypoints.borrow().is_empty() {
            self.pitch.clear_path();
        } else {
            self.draw_current_path();
        }
    }

    fn pick_at(&self, square: Square) -> FinishPick {
        let finish = self.current_finish().filter(|finish| finish.at == square);
        finish.map_or(FinishPick::Plain, |finish| finish.pick)
    }

    fn draw_pass_zones(&self, game: &Match, from: Square) {
        let kinds = weather_effects(game.weather).pass_types;
        self.pitch
            .draw_pass_zones(&get_all_ranges(&game.format, from, kinds));
    }

    fn draw_throw_aim(&self, game: &Match, aim: Square) {
        self.keep_route();
        let thrower = self.planned_player(game);
        let Some((thrower, from)) = thrower
            .as_ref()
            .and_then(|thrower| Some((thrower, thrower.at?)))
        else {
            return;
        };
        self.draw_pass_zones(game, from);
        let is_hail_mary = self.mode.get() == Some(Action::Pass)
            && hail_mary_throw(thrower, aim, self.pick_at(aim));
        let range = measure_range(
            &game.format,
            MeasureRangeArgs {
                from,
                to: aim,
                hail_mary: is_hail_mary,
            },
        );
        self.pitch.draw_pass_line(from, aim, Some(range.kind));
        if is_hail_mary {
            return self.pitch.clear_layer(Layer::PassIntercept);
        }
        let opponents: Vec<&Player> = game.opponents_of(thrower.team).collect();
        let attempts = check_interceptions(&CheckInterceptionsArgs {
            from,
            target: aim,
            opponents: &opponents,
            is_accurate: true,
        });
        let threats: Vec<PlayerId> = attempts.iter().map(|attempt| attempt.player).collect();
        self.pitch.draw_intercept_zone(
            (from, aim),
            &get_interception_squares(&game.format, from, aim),
            &squares_of(game, &threats),
        );
    }

    fn draw_handoff_aim(&self, game: &Match) {
        self.keep_route();
        self.pitch.clear_pass_visualization();
        let Some(hander) = self.planned_player(game) else {
            return;
        };
        let mates: Vec<&Player> = game.teammates_of(hander.id).collect();
        let targets = legal_handoff_targets(&hander, &mates).filter_map(|mate| mate.at);
        self.pitch
            .draw_handoff_targets(&targets.collect::<Vec<_>>());
    }

    fn draw_team_mate_zones(&self, game: &Match) -> Option<Square> {
        self.keep_route();
        let from = self.planned_player(game)?.at?;
        if self.team_mate.get().is_none() {
            self.pitch.clear_pass_visualization();
            return None;
        }
        let zones = get_all_ranges(&game.format, from, &TEAM_MATE_RANGES);
        self.pitch.draw_pass_zones(&zones);
        Some(from)
    }

    fn draw_team_mate_aim(&self, game: &Match, aim: Square) {
        let Some(from) = self.draw_team_mate_zones(game) else {
            return;
        };
        let args = MeasureRangeArgs {
            from,
            to: aim,
            hail_mary: false,
        };
        let PassRange { kind, .. } = measure_range(&game.format, args);
        let is_near = is_throw_teammate_in_range(&game.format, from, aim);
        self.pitch
            .draw_pass_line(from, aim, is_near.then_some(kind));
    }

    fn draw_foul_targets(&self, game: &Match) {
        self.keep_route();
        self.pitch.clear_layer(Layer::Highlight);
        let Some(fouler) = self.planned_player(game) else {
            return;
        };
        let is_near = |at: &Square| fouler.at.is_some_and(|from| from.distance(*at) <= 1);
        let downed = game
            .opponents_of(fouler.team)
            .filter(|rival| is_downed(rival));
        for square in downed.filter_map(|rival| rival.at).filter(is_near) {
            self.pitch.highlight_square(square, FOUL_TARGET);
        }
    }

    fn jump_landings(&self, game: &Match, player: &Player) -> Vec<JumpLanding> {
        let mut landings: Vec<JumpLanding> = Vec::new();
        let route = self.waypoints.borrow().clone();
        for target in self.planned_jump_targets(game, player) {
            if landings.iter().any(|landing| landing.square == target.dest) {
                continue;
            }
            let mut whole = route.clone();
            whole.push(RouteStep::jump(target));
            let rolls = route_rerolls(game, player, &whole);
            let rolls = rolls.iter().filter(|roll| roll.square == target.dest);
            landings.push(JumpLanding {
                square: target.dest,
                rolls: rolls
                    .map(|roll| RouteRoll {
                        kind: roll.kind,
                        square: roll.square,
                        target: roll.target,
                        can_reroll: roll.reroll.is_some(),
                    })
                    .collect(),
            });
        }
        landings
    }

    pub(super) fn draw_jump_aim(&self, hovered: Option<Square>) {
        self.pitch.clear_pass_visualization();
        self.draw_current_path();
        let game = self.show.live();
        let player = self.selected.get().and_then(|player| game.find(player));
        let Some((player, from)) = player.and_then(|player| Some((player, self.plan_end(player)?)))
        else {
            return;
        };
        self.pitch.draw_jump_targets(&JumpFan {
            from,
            landings: self.jump_landings(&game, player),
            hovered,
        });
    }

    fn is_throwing(&self) -> bool {
        let (mode, step) = (self.mode.get(), self.step.get());
        (mode == Some(Action::Pass) && step == Some(StepId::Pass))
            || (mode == Some(Action::ThrowBomb) && step == Some(StepId::Bomb))
    }

    fn is_at(&self, mode: Action, step: StepId) -> bool {
        self.mode.get() == Some(mode) && self.step.get() == Some(step)
    }

    fn draw_action_aim(&self, aim: Square) -> bool {
        let game = self.show.live();
        if self.is_throwing() {
            self.draw_throw_aim(&game, aim);
        } else if self.is_at(Action::Handoff, StepId::Handoff) {
            self.draw_handoff_aim(&game);
        } else if self.is_at(Action::ThrowTeamMate, StepId::Throw) {
            self.draw_team_mate_aim(&game, aim);
        } else if self.is_at(Action::Foul, StepId::Foul) {
            self.draw_foul_targets(&game);
        } else {
            return self.step.get() == Some(StepId::LeaveBall);
        }
        true
    }

    pub(super) fn preview_square(&self, square: Square) {
        self.update_target_preview(square);
        let is_target = !self.is_busy.get() && self.target_preview.is_shown();
        let focus = if is_target {
            Focus::Target
        } else {
            Focus::Square
        };
        self.pitch.highlight_hover_square(square, focus);
        if self.is_busy.get() || self.is_route_held.get() {
            return;
        }
        if self.selected.get().is_none() {
            self.pitch.clear_path();
            return self.pitch.clear_pass_visualization();
        }
        self.preview_plan(square);
    }

    fn preview_plan(&self, square: Square) {
        if self.is_aiming_jump.get() {
            return self.draw_jump_aim(Some(square));
        }
        let aim = self.current_finish().map_or(square, |finish| finish.at);
        if self.draw_action_aim(aim) {
            return;
        }
        self.pitch.clear_pass_visualization();
        if self.show.live().player_at(square).is_some() {
            self.keep_route();
        } else {
            self.draw_path(square);
        }
    }

    fn draw_aim_zones(&self) {
        let game = self.show.live();
        if self.is_at(Action::ThrowTeamMate, StepId::Throw) {
            self.draw_team_mate_zones(&game);
            return;
        }
        let thrower = self.planned_player(&game).filter(|_| self.is_throwing());
        if let Some(from) = thrower.and_then(|thrower| thrower.at) {
            self.draw_pass_zones(&game, from);
        }
    }

    pub(super) fn preview_aim(&self) {
        if let Some(finish) = self.current_finish() {
            return self.preview_square(finish.at);
        }
        self.pitch.clear_pass_visualization();
        self.keep_route();
        if self.selected.get().is_some() && !self.is_aiming_jump.get() {
            self.draw_aim_zones();
        }
    }

    fn ring_assists(&self, game: &Match, (ours, theirs): (&[PlayerId], &[PlayerId])) {
        self.pitch
            .draw_assist_rings(&squares_of(game, ours), &squares_of(game, theirs));
    }

    fn block_target_preview(&self, aim: &Aim) -> TargetLines {
        let analysis = analyze_block(
            &aim.game.format,
            &AnalyzeBlockArgs {
                attacker: aim.actor,
                defender: aim.target,
                all_players: &board_with(aim.game, aim.actor),
                active_team: aim.game.active_team,
            },
        );
        let preview = BlockPreview {
            analysis: &analysis,
            attacker: aim.actor,
            defender: aim.target,
            viewer: aim.actor.team,
        };
        let mut lines = preview.lines(aim.game);
        if !aim.from.is_beside(aim.square) {
            lines.push("Click to plan a route next to them.".into());
        }
        let assists = (
            analysis.attacker_assists.as_slice(),
            analysis.defender_assists.as_slice(),
        );
        self.ring_assists(aim.game, assists);
        TargetLines {
            square: aim.square,
            lines: texts(lines),
            is_dangerous: analysis.is_uphill,
        }
    }

    fn foul_target_preview(&self, aim: &Aim) -> TargetLines {
        let players = board_with(aim.game, aim.actor);
        let foul = foul_preview(aim.game, (aim.actor, aim.target), &players);
        let assists = (
            foul.analysis.offensive_assists.as_slice(),
            foul.analysis.defensive_assists.as_slice(),
        );
        self.ring_assists(aim.game, assists);
        TargetLines {
            square: aim.square,
            lines: texts(foul.lines),
            is_dangerous: true,
        }
    }

    fn throw_target_preview(&self, aim: &Aim, throwing: Throwing) -> Preview {
        let throw = Throw {
            game: aim.game,
            passer: aim.actor,
            receiver: Some(aim.target),
            square: aim.square,
            throwing,
            pick: self.pick_at(aim.square),
        };
        let needs = throw.needs();
        let does_fly = throwing == Throwing::Pass;
        let catch = needs.catch.unwrap_or(HARDEST_ROLL);
        let pass = RollLine {
            name: needs.name().into(),
            target: needs.pass,
            reroll: skill_reroll_for(aim.game, aim.actor, PlanRollKind::Pass),
        };
        let caught = RollLine {
            name: "Catch".into(),
            target: catch,
            reroll: skill_reroll_for(aim.game, aim.target, PlanRollKind::Catch),
        };
        let intercepts = if does_fly && !needs.is_hail_mary {
            throw.interceptions()
        } else {
            Interceptions::default()
        };
        self.pitch.draw_interception_rolls(&intercepts.rolls);
        let rolls = does_fly.then_some(prompt(PromptRollType::Pass, needs.pass));
        let rolls = rolls
            .into_iter()
            .chain([prompt(PromptRollType::Catch, catch)]);
        let lines = does_fly.then_some(pass).into_iter().chain([caught]);
        Preview {
            lines: Some(TargetLines {
                square: aim.square,
                lines: lines
                    .map(PreviewLine::Roll)
                    .chain(texts(intercepts.lines))
                    .collect(),
                is_dangerous: false,
            }),
            aim: Some(StepPrompt {
                player: aim.actor.id,
                rolls: rolls.collect(),
            }),
        }
    }

    fn is_block_aim(&self, aim: &Aim) -> bool {
        matches!(self.mode.get(), Some(Action::Block | Action::Blitz))
            && self.replacement.get().is_none()
            && is_standing_opponent(aim.actor, aim.target)
    }

    fn throwing_at_mate(&self) -> Option<Throwing> {
        let pass = self
            .is_at(Action::Pass, StepId::Pass)
            .then_some(Throwing::Pass);
        let handoff = self.is_at(Action::Handoff, StepId::Handoff);
        pass.or(handoff.then_some(Throwing::Handoff))
    }

    fn preview_of(&self, aim: &Aim) -> Preview {
        if self.is_block_aim(aim) {
            return Preview {
                lines: Some(self.block_target_preview(aim)),
                aim: None,
            };
        }
        let is_opponent = aim.target.team != aim.actor.team;
        let is_beside = aim.from.is_beside(aim.square);
        let is_foul = self.mode.get() == Some(Action::Foul);
        if is_foul && is_beside && is_opponent && is_downed(aim.target) {
            return Preview {
                lines: Some(self.foul_target_preview(aim)),
                aim: None,
            };
        }
        self.throwing_at_mate()
            .filter(|_| !is_opponent)
            .map_or_default(|throwing| self.throw_target_preview(aim, throwing))
    }

    fn update_target_preview(&self, square: Square) {
        if self.is_busy.get() {
            return;
        }
        self.target_preview.clear();
        self.show.tell(&Event::TargetRollPreview(None));
        self.pitch.clear_layer(Layer::AssistRing);
        self.pitch.clear_layer(Layer::InterceptRollLabel);
        self.show.tell(&Event::RoutePreview(None));
        let game = self.show.live();
        let actor = self.planned_player(&game);
        let target = game.player_at(square);
        let (Some(actor), Some(target)) = (&actor, target) else {
            return;
        };
        let Some(from) = actor.at.filter(|_| target.id != actor.id) else {
            return;
        };
        let Preview { lines, aim } = self.preview_of(&Aim {
            game: &game,
            actor,
            target,
            from,
            square,
        });
        self.target_preview.show(lines);
        self.target_preview.publish(&self.show);
        self.show.tell(&Event::PassAimed(aim));
    }
}
