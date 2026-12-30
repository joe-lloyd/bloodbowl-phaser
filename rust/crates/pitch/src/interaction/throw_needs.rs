use alloc::vec::Vec;

use domain::{
    controllers::pass_controller::{
        CheckInterceptionsArgs, MeasureRangeArgs, PassRange, check_interceptions, measure_range,
    },
    events::FinishPick,
    game::Match,
    kickoff::drive_effects::with_drive_modifiers,
    rules::{
        roll_preview::{
            CatchTargetArgs, PassThrow, bomb_intercept_preview_line, bomb_throw_target,
            catch_target, intercept_preview_line, pass_target, throw_conditions,
        },
        weather::weather_effects,
    },
    skill::Skill,
    skills::contexts::CatchOrigin,
    square::Square,
    state::player::Player,
};

use super::plan::hail_mary_throw;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(super) enum Throwing {
    Pass,
    Handoff,
    Bomb,
}

#[derive(Clone, Copy)]
pub(super) struct Throw<'a> {
    pub(super) game: &'a Match,
    pub(super) passer: &'a Player,
    pub(super) receiver: Option<&'a Player>,
    pub(super) square: Square,
    pub(super) throwing: Throwing,
    pub(super) pick: FinishPick,
}

pub(super) struct ThrowNeeds {
    pub(super) range: PassRange,
    pub(super) is_hail_mary: bool,
    pub(super) pass: i32,
    pub(super) catch: Option<i32>,
}

impl ThrowNeeds {
    pub(super) const fn name(&self) -> &'static str {
        if self.is_hail_mary {
            "Hail Mary"
        } else {
            self.range.kind.word()
        }
    }
}

#[derive(Default)]
pub(super) struct Interceptions {
    pub(super) lines: Vec<alloc::string::String>,
    pub(super) rolls: Vec<(Square, i32)>,
}

impl Throw<'_> {
    fn catch_need(&self) -> Option<i32> {
        let receiver = self.receiver?;
        let rivals = self.game.opponents_of(receiver.team);
        let moved = |rival| {
            if self.is_passer(rival) {
                self.passer
            } else {
                rival
            }
        };
        let opponents: Vec<&Player> = rivals.map(moved).collect();
        let origin = if self.throwing == Throwing::Handoff {
            CatchOrigin::Handoff
        } else {
            CatchOrigin::Pass
        };
        let args = CatchTargetArgs {
            player: &with_drive_modifiers(self.game, receiver),
            opponents: &opponents,
            origin,
        };
        Some(catch_target(self.game, &args))
    }

    fn is_passer(&self, player: &Player) -> bool {
        player.id == self.passer.id
    }

    fn pass_need(&self, range: PassRange) -> i32 {
        let passer = with_drive_modifiers(self.game, self.passer);
        let opponents: Vec<&Player> = self.game.opponents_of(self.passer.team).collect();
        if self.throwing == Throwing::Bomb {
            let weather = weather_effects(self.game.weather).passing_ability;
            return bomb_throw_target(&passer, &opponents, range.modifier + weather);
        }
        pass_target(&PassThrow {
            player: &passer,
            opponents: &opponents,
            conditions: throw_conditions(self.game, self.passer, range.kind),
            range,
        })
    }

    pub(super) fn needs(&self) -> ThrowNeeds {
        let is_hail_mary =
            self.throwing == Throwing::Pass && hail_mary_throw(self.passer, self.square, self.pick);
        let args = MeasureRangeArgs {
            from: self.passer.at.unwrap_or(self.square),
            to: self.square,
            hail_mary: is_hail_mary,
        };
        let range = measure_range(&self.game.format, args);
        ThrowNeeds {
            range,
            is_hail_mary,
            pass: self.pass_need(range),
            catch: self.catch_need(),
        }
    }

    fn is_out_of_the_clouds(&self, interceptor: &Player) -> bool {
        self.throwing != Throwing::Bomb
            && self.passer.has(Skill::CloudBurster)
            && !interceptor.has(Skill::VeryLongLegs)
    }

    pub(super) fn interceptions(&self) -> Interceptions {
        let Some(from) = self.passer.at else {
            return Interceptions::default();
        };
        let game = self.game;
        let opponents: Vec<&Player> = game.opponents_of(self.passer.team).collect();
        let mates = game.teammates_of(self.passer.id);
        let passing_team: Vec<&Player> = [self.passer].into_iter().chain(mates).collect();
        let attempts = check_interceptions(&CheckInterceptionsArgs {
            from,
            target: self.square,
            opponents: &opponents,
            is_accurate: true,
        });
        let mut found = Interceptions::default();
        for interceptor in attempts
            .iter()
            .filter_map(|attempt| game.find(attempt.player))
        {
            if self.is_out_of_the_clouds(interceptor) {
                continue;
            }
            let line = if self.throwing == Throwing::Bomb {
                bomb_intercept_preview_line(interceptor, &passing_team)
            } else {
                intercept_preview_line(game, interceptor, &passing_team)
            };
            found.lines.push(line.text(interceptor));
            found
                .rolls
                .extend(interceptor.at.map(|at| (at, line.accurate)));
        }
        found
    }
}
