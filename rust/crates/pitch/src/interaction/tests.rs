use alloc::{format, rc::Rc, string::String, vec, vec::Vec};
use core::cell::RefCell;

use domain::{
    commands::{ChooseBlockResult, ChooseFollowUp, Command},
    dice::Dice,
    events::{
        ActionPlan, ActionSelected, ConfirmationResult, Event, FinishPick, PickFinish, PlanStage,
        PreviewLine, RoutePreview, StepSelected, WizardTargeting,
    },
    game::{Match, Voice},
    ids::{PlayerId, TeamId},
    managers::block_manager::preview_block,
    skill::{Known, Skill},
    square::Square,
    state::{
        player::Stats,
        questions::{ChoiceKind, InducementQuestion, Pending, Spell},
        turn::BallSlot,
        words::{Action, Status},
    },
};

use super::Interaction;
use crate::{
    camera::Answer,
    freeze::Freeze,
    iso::grid_to_pixel,
    phases::Phases,
    playback::Pace,
    rig::{Art2d, Rig, Spot, player},
    show::{Company, Deed, Outcome, Rank, Viewer},
};

const OURS: usize = 0;
const THEIRS: usize = 1;
const FAR: Spot = (THEIRS, (18, 9));

struct Hands {
    rig: Rig,
    interaction: Rc<Interaction>,
    told: Rc<RefCell<Vec<Event>>>,
    deeds: Rc<RefCell<Vec<&'static str>>>,
}

fn at((x, y): (i8, i8)) -> Square {
    Square::new(x, y)
}

fn seed_for(rolls: &[i32]) -> i64 {
    let does_roll = |seed: &i64| {
        let mut dice = Dice::new(*seed);
        rolls.iter().all(|roll| dice.die(6) == *roll)
    };
    (0..2_000_000).find(does_roll).unwrap()
}

fn learn(game: &mut Match, place: usize, skill: Skill) {
    game.players[place].skills.learn(Known {
        skill,
        parameter: None,
        granted: false,
    });
}

fn give_ball(game: &mut Match, square: (i8, i8)) {
    game.balls = vec![BallSlot {
        at: Some(at(square)),
        is_stray: false,
    }];
}

fn open_turn(game: &mut Match) {
    game.voice = Voice::Showing;
    game.active_team = Some(TeamId::FIRST);
    game.turn.team = Some(TeamId::FIRST);
    for player in &mut game.players {
        player.stats = Stats {
            ma: 6,
            st: 3,
            ag: 3,
            pa: 4,
            av: 9,
        };
    }
    give_ball(game, (1, 1));
}

impl Hands {
    fn on(spots: &[Spot], edit: impl FnOnce(&mut Match)) -> Self {
        let rig = Rig::new(spots, Art2d::Whole);
        rig.change(|game| {
            open_turn(game);
            edit(game);
        });
        let interaction = Interaction::new(&rig.show, &rig.pitch, &rig.players);
        rig.show.playback().set_pace(Pace::Skipped);
        let (told, deeds) = (
            Rc::<RefCell<Vec<Event>>>::default(),
            Rc::<RefCell<Vec<&'static str>>>::default(),
        );
        let (diary, ledger) = (Rc::clone(&told), Rc::clone(&deeds));
        rig.show.listen(Rank::Handlers, move |event| {
            diary.borrow_mut().push(event.clone());
        });
        rig.show.set_witness(move |deed| {
            if let Deed::Command(command) = deed {
                ledger.borrow_mut().push(command.word());
            }
        });
        let hands = Self {
            rig,
            interaction,
            told,
            deeds,
        };
        hands.wait();
        hands
    }

    fn wait(&self) {
        for _ in 0..400 {
            self.rig.show.step(20.0);
        }
    }

    fn press(&self, square: (i8, i8)) {
        self.interaction
            .handle_pointer_down(grid_to_pixel(at(square)));
        self.wait();
    }

    fn hover(&self, square: (i8, i8)) {
        self.interaction
            .handle_pointer_move(grid_to_pixel(at(square)));
    }

    fn send(&self, event: &Event) {
        self.rig.show.tell(event);
        self.wait();
    }

    fn act(&self, place: usize, action: Action) {
        let square = self.place_of(place).unwrap();
        self.press((square.x, square.y));
        self.send(&Event::ActionSelected(ActionSelected {
            action,
            player: player(place),
            block_replacement: None,
            razzle_dazzle: None,
            half: None,
            against: None,
            team_mate_mode: None,
        }));
    }

    fn take_step(&self, step: &str) {
        self.send(&Event::StepSelected(StepSelected { step: step.into() }));
    }

    fn go(&self) {
        self.send(&Event::GoMovePlan);
    }

    fn place_of(&self, place: usize) -> Option<Square> {
        self.rig.show.live().players[place].at
    }

    fn ball(&self) -> Option<Square> {
        self.rig.show.live().ball_square(0)
    }

    fn last<T>(&self, pick: impl Fn(&Event) -> Option<T>) -> Option<T> {
        self.told.borrow().iter().rev().find_map(pick)
    }

    fn plan(&self) -> Option<ActionPlan> {
        self.last(|event| {
            let Event::ActionPlan(plan) = event else {
                return None;
            };
            Some(plan.clone())
        })
        .flatten()
    }

    fn stages(&self) -> Vec<String> {
        let stages = self.plan().map_or_default(|plan| plan.stages);
        stages.iter().map(stage_text).collect()
    }

    fn route(&self) -> Option<RoutePreview> {
        self.last(|event| {
            let Event::RoutePreview(route) = event else {
                return None;
            };
            Some(route.clone())
        })
        .flatten()
    }

    fn target_lines(&self) -> Vec<String> {
        let shown = self.last(|event| {
            let Event::TargetRollPreview(preview) = event else {
                return None;
            };
            Some(preview.clone())
        });
        let lines = shown.flatten().map_or_default(|preview| preview.lines);
        lines.iter().map(line_text).collect()
    }

    fn count(&self, name: &str) -> usize {
        let told = self.told.borrow();
        told.iter().filter(|event| event.name() == name).count()
    }

    fn deeds(&self) -> Vec<&'static str> {
        self.deeds.take()
    }
}

fn line_text(line: &PreviewLine) -> String {
    match line {
        PreviewLine::Text(text) => text.clone(),
        PreviewLine::Roll(roll) => format!("{} {}+", roll.name, roll.target),
    }
}

fn stage_text(stage: &PlanStage) -> String {
    let rolls: Vec<String> = stage
        .rolls
        .iter()
        .map(|roll| format!("{} {}+", roll.name, roll.target))
        .collect();
    format!("{}: {}", stage.label, rolls.join(", "))
}

#[test]
fn a_route_shows_its_dodge_and_its_rush_and_a_second_press_runs_it() {
    let hands = Hands::on(&[(OURS, (5, 5)), (THEIRS, (4, 5)), FAR], |game| {
        game.players[0].stats.ma = 3;
        game.dice = Dice::new(seed_for(&[6, 6]));
    });
    hands.press((5, 5));
    hands.hover((9, 5));
    let route = hands.route().unwrap();
    let rolls: Vec<(String, i32, Square)> = route
        .rolls
        .iter()
        .map(|roll| (format!("{}", roll.kind), roll.target, roll.square))
        .collect();
    assert_eq!(route.movement_left, 3);
    assert_eq!(
        rolls,
        [
            ("dodge".into(), 3, at((6, 5))),
            ("rush".into(), 2, at((9, 5)))
        ]
    );
    hands.press((9, 5));
    assert_eq!(hands.stages(), ["Move 4 squares: Dodge 3+, Rush 2+"]);
    assert_eq!(hands.deeds(), ["declare-action"]);
    hands.press((9, 5));
    assert_eq!(hands.place_of(0), Some(at((9, 5))));
    assert_eq!(hands.deeds(), ["move", "move", "move"]);
    assert_eq!(hands.plan(), None);
}

#[test]
fn a_jump_is_planned_from_the_end_of_the_route() {
    let hands = Hands::on(&[(OURS, (9, 5)), (THEIRS, (11, 5)), FAR], |game| {
        game.players[0].stats.ma = 1;
        game.players[1].status = Status::Prone;
        game.dice = Dice::new(seed_for(&[6, 6, 6]));
    });
    hands.act(0, Action::Move);
    hands.press((10, 5));
    hands.take_step("jump");
    hands.press((12, 5));
    assert_eq!(
        hands.stages(),
        ["Move 3 squares: Rush 2+, Rush 2+, Jump 3+"]
    );
    hands.go();
    assert_eq!(hands.place_of(0), Some(at((12, 5))));
}

#[test]
fn one_press_beside_an_opponent_opens_the_block() {
    let hands = Hands::on(
        &[(OURS, (10, 5)), (THEIRS, (11, 5)), (OURS, (12, 5))],
        |_| {},
    );
    hands.press((10, 5));
    hands.press((11, 5));
    let dialog = hands.last(|event| {
        let Event::BlockDialog(dialog) = event else {
            return None;
        };
        Some((dialog.defender, dialog.analysis.dice_count))
    });
    assert_eq!(dialog, Some((player(1), 2)));
    assert_eq!(hands.deeds(), ["declare-action"]);
    assert_eq!(hands.interaction.selected_player(), None);
}

#[test]
fn a_blitz_walks_to_the_defender_and_rolls_the_block() {
    let hands = Hands::on(&[(OURS, (5, 5)), (THEIRS, (9, 5))], |_| {});
    hands.act(0, Action::Blitz);
    hands.hover((9, 5));
    assert_eq!(
        hands.target_lines(),
        [
            "1 die, you pick",
            "ST 3 vs 3",
            "Click to plan a route next to them."
        ]
    );
    hands.press((9, 5));
    assert_eq!(hands.stages(), ["Move 3 squares: ", "Block #1 player-1: "]);
    hands.go();
    let rolled = hands.last(|event| {
        let Event::RollBlockDice(rolled) = event else {
            return None;
        };
        Some((rolled.defender, rolled.num_dice))
    });
    assert_eq!(rolled, Some((player(1), 1)));
    assert_eq!(hands.place_of(0), Some(at((8, 4))));
}

#[test]
fn refreshing_the_blitz_preview_after_the_roll_does_not_keep_the_pitch_frozen() {
    let hands = Hands::on(&[(OURS, (11, 7)), (THEIRS, (10, 7))], |game| {
        game.players[0].stats.st = 4;
        game.dice = Dice::new(69);
    });
    let show = &hands.rig.show;
    let _guard = Freeze::new(show);
    Phases::install(show);
    hands.act(0, Action::Blitz);
    hands.press((10, 7));
    hands.go();
    show.rehearse(|game| preview_block(game, player(0), player(1)));
    show.command(&Command::ChooseBlockResult(ChooseBlockResult { index: 0 }));
    hands.press((9, 7));
    assert!(matches!(show.live().pending, Some(Pending::FollowUp(_))));
    assert_eq!(show.stage().speed(), 0.0);
    show.command(&Command::ChooseFollowUp(ChooseFollowUp { follow_up: true }));
    hands.wait();
    assert_eq!(hands.place_of(0), Some(at((10, 7))));
    assert!((show.stage().speed() - 1.0).abs() < f64::EPSILON);
}

#[test]
fn a_pass_needs_the_ball_first_and_then_throws_it() {
    let hands = Hands::on(&[(OURS, (6, 5)), (OURS, (12, 5)), FAR], |game| {
        give_ball(game, (7, 6));
        game.dice = Dice::new(seed_for(&[6, 6, 6]));
    });
    hands.act(0, Action::Pass);
    hands.press((7, 5));
    hands.press((12, 5));
    let blocked = hands.plan().and_then(|plan| plan.blocked);
    assert_eq!(
        blocked.as_deref(),
        Some("They need the ball first. Route them over it.")
    );
    hands.send(&Event::ClearMovePlan);
    hands.send(&Event::ClearMovePlan);
    hands.take_step("move");
    hands.press((7, 6));
    hands.press((12, 5));
    assert_eq!(
        hands.stages(),
        [
            "Move 1 square: Pick up 3+",
            "Throw: Short Pass 5+",
            "Caught by #1 player-1: Catch 3+"
        ]
    );
    assert_eq!(hands.plan().unwrap().blocked, None);
    hands.go();
    assert_eq!(hands.ball(), Some(at((12, 5))));
}

#[test]
fn a_foul_counts_every_assist() {
    let hands = Hands::on(
        &[(OURS, (5, 5)), (THEIRS, (6, 5)), (OURS, (7, 5)), FAR],
        |game| {
            game.players[1].status = Status::Prone;
        },
    );
    hands.act(0, Action::Foul);
    hands.press((6, 5));
    assert_eq!(hands.stages(), ["Foul #1 player-1: Armour, all assists 8+"]);
    hands.deeds();
    hands.go();
    assert_eq!(hands.deeds(), ["foul"]);
}

fn bone_head_move() -> Hands {
    Hands::on(&[(OURS, (5, 5)), FAR], |game| {
        learn(game, 0, Skill::BoneHead);
        game.dice = Dice::new(seed_for(&[6]));
    })
}

fn seat(hands: &Hands, company: Company) {
    let team = (company != Company::Local).then_some(TeamId::FIRST);
    hands.rig.show.set_viewer(Viewer { company, team });
}

#[test]
fn a_roll_before_acting_waits_for_go_in_every_match() {
    for company in [Company::Local, Company::Computer, Company::Online] {
        let hands = bone_head_move();
        seat(&hands, company);
        hands.act(0, Action::Move);
        hands.press((7, 5));
        assert_eq!(
            hands.stages(),
            ["Before acting: Bone Head 2+", "Move 2 squares: "]
        );
        assert_eq!(hands.count("diceRoll"), 0);
        hands.go();
        assert_eq!(hands.count("diceRoll"), 1);
        assert_eq!(hands.place_of(0), Some(at((7, 5))));
    }
}

#[test]
fn an_online_plan_waits_for_the_host_to_roll_before_it_moves() {
    let hands = bone_head_move();
    seat(&hands, Company::Online);
    let sent = Rc::new(RefCell::new(Vec::new()));
    let post = Rc::clone(&sent);
    hands
        .rig
        .show
        .set_desk(move |command| post.borrow_mut().push(command.clone()));
    hands.act(0, Action::Move);
    hands.press((7, 5));
    assert!(sent.borrow().is_empty());
    hands.go();
    let words = || -> Vec<&str> { sent.borrow().iter().map(Command::word).collect() };
    assert_eq!(words(), ["declare-action"]);
    for word in ["declare-action", "move"] {
        let command = sent.borrow().last().unwrap().clone();
        assert_eq!(command.word(), word);
        assert_eq!(hands.rig.show.execute(&command), Outcome::Done);
        hands.wait();
    }
    assert_eq!(hands.place_of(0), Some(at((7, 5))));
}

#[test]
fn a_prone_player_plans_his_way_up_before_he_rolls() {
    let hands = bone_head_move();
    hands
        .rig
        .change(|game| game.players[0].status = Status::Prone);
    hands.act(0, Action::Move);
    hands.press((7, 5));
    assert_eq!(
        hands.stages()[..2],
        ["Before acting: Bone Head 2+", "Stand up: "]
    );
    hands.go();
    assert_eq!(hands.count("diceRoll"), 1);
    assert_eq!(hands.place_of(0), Some(at((7, 5))));
}

fn stupid_thrower() -> Hands {
    let hands = Hands::on(&[(OURS, (5, 5)), (OURS, (5, 6)), FAR], |game| {
        learn(game, 0, Skill::ReallyStupid);
        learn(game, 0, Skill::ThrowTeamMate);
        learn(game, 1, Skill::RightStuff);
        game.dice = Dice::new(seed_for(&[6]));
    });
    seat(&hands, Company::Computer);
    hands
}

#[test]
fn a_thrower_who_rolls_first_can_still_pick_the_team_mate_afterwards() {
    let hands = stupid_thrower();
    hands.act(0, Action::ThrowTeamMate);
    hands.go();
    assert_eq!(hands.deeds(), ["declare-action"]);
    hands.press((5, 6));
    hands.press((8, 5));
    hands.go();
    assert_eq!(hands.deeds(), ["throw-teammate"]);
}

#[test]
fn a_stupid_thrower_picks_the_team_mate_and_the_square_before_he_rolls() {
    let hands = stupid_thrower();
    hands.act(0, Action::ThrowTeamMate);
    hands.press((5, 6));
    hands.press((8, 5));
    assert!(hands.stages()[0].starts_with("Before acting: Really Stupid"));
    assert_eq!(hands.deeds(), Vec::<&str>::new());
    hands.go();
    assert_eq!(hands.deeds(), ["declare-action", "throw-teammate"]);
}

#[test]
fn a_block_picks_its_target_before_the_roll() {
    let hands = Hands::on(&[(OURS, (5, 5)), (THEIRS, (6, 5)), FAR], |game| {
        learn(game, 0, Skill::BoneHead);
        game.dice = Dice::new(seed_for(&[6]));
    });
    hands.act(0, Action::Block);
    assert_eq!(hands.stages(), ["Before acting: Bone Head 2+"]);
    hands.press((6, 5));
    assert_eq!(hands.deeds(), Vec::<&str>::new());
    confirm(&hands);
    assert_eq!(hands.deeds(), ["declare-action"]);
    assert_eq!(hands.count("diceRoll"), 1);
}

fn confirm(hands: &Hands) {
    let asked = hands.last(|event| {
        let Event::RequestConfirmation(asked) = event else {
            return None;
        };
        Some((asked.action_id.clone(), asked.title.clone()))
    });
    let (action_id, title) = asked.unwrap();
    assert_eq!(title, "player-0 must roll first");
    hands.send(&Event::ConfirmationResult(ConfirmationResult {
        confirmed: true,
        alternative: None,
        action_id,
    }));
}

#[test]
fn a_dragged_route_grows_and_goes_back() {
    let hands = Hands::on(&[(OURS, (5, 5)), FAR], |_| {});
    let drag = |square| {
        hands.interaction.drag_route_to(grid_to_pixel(at(square)));
        hands.plan().map(|plan| plan.squares)
    };
    let start = grid_to_pixel(at((5, 5)));
    assert_eq!(hands.interaction.start_route_drag(start), Answer::Taken);
    assert_eq!(drag((6, 5)), Some(1));
    assert_eq!(drag((7, 6)), Some(2));
    assert_eq!(drag((7, 7)), Some(3));
    assert_eq!(drag((7, 6)), Some(2));
    assert_eq!(drag((5, 5)), None);
}

fn walk_with_a_failed_dodge(company: Company) -> Hands {
    let hands = Hands::on(&[(OURS, (8, 5)), (THEIRS, (7, 5)), FAR], |game| {
        learn(game, 0, Skill::Dodge);
        game.dice = Dice::new(seed_for(&[1, 6]));
    });
    let team = (company != Company::Local).then_some(TeamId::FIRST);
    hands.rig.show.set_viewer(Viewer { company, team });
    hands.press((8, 5));
    hands.press((11, 5));
    hands.press((11, 5));
    let reply = domain::commands::UseReroll {
        accept: true,
        source: None,
    };
    let reply = domain::commands::Command::UseReroll(reply);
    hands.rig.show.command(&reply);
    hands.wait();
    hands
}

#[test]
fn a_re_roll_on_the_way_goes_on_in_a_local_match() {
    let hands = walk_with_a_failed_dodge(Company::Local);
    assert_eq!(hands.place_of(0), Some(at((11, 5))));
}

#[test]
fn a_re_roll_on_the_way_keeps_the_rest_of_the_plan_against_the_computer() {
    let hands = walk_with_a_failed_dodge(Company::Computer);
    assert_eq!(hands.place_of(0), Some(at((9, 5))));
    assert_eq!(hands.stages(), ["Move 2 squares: "]);
}

#[test]
fn a_hail_mary_inside_the_ruler_is_a_choice() {
    let hands = Hands::on(&[(OURS, (10, 5)), (OURS, (14, 5)), FAR], |game| {
        give_ball(game, (10, 5));
        learn(game, 0, Skill::HailMaryPass);
    });
    hands.act(0, Action::Pass);
    hands.press((14, 5));
    assert_eq!(hands.stages()[0], "Throw: Short Pass 5+");
    let pick = FinishPick::HailMary;
    hands.send(&Event::PickFinish(PickFinish { pick }));
    assert_eq!(hands.stages()[0], "Throw: Hail Mary 6+");
}

#[test]
fn a_press_off_the_pitch_and_a_new_turn_put_the_player_down() {
    let hands = Hands::on(&[(OURS, (5, 5)), FAR], |_| {});
    let selected = |hands: &Hands| -> Option<PlayerId> { hands.interaction.selected_player() };
    hands.press((5, 5));
    assert_eq!(selected(&hands), Some(player(0)));
    hands.press((-3, 5));
    assert_eq!(selected(&hands), None);
    hands.press((5, 5));
    hands.press((9, 9));
    assert_eq!(hands.interaction.last_waypoint(), Some(at((9, 9))));
    hands.rig.show.command(&domain::commands::Command::EndTurn(
        domain::commands::Nothing {},
    ));
    hands.wait();
    assert_eq!(selected(&hands), None);
}

#[test]
fn a_raging_squig_waits_for_a_valid_target_before_reopening_its_activation() {
    let spots = [(OURS, (5, 5)), (OURS, (6, 5)), (OURS, (5, 4)), FAR];
    let hands = Hands::on(&spots, |game| {
        learn(game, 0, Skill::SquigRage);
        game.dice = Dice::new(seed_for(&[1, 2, 2]));
    });
    seat(&hands, Company::Computer);
    hands.act(0, Action::Move);
    hands.go();
    assert!(matches!(
        hands.rig.show.live().pending,
        Some(Pending::Bite(_))
    ));
    hands.deeds();
    hands.press((4, 4));
    assert_eq!(hands.deeds(), Vec::<&str>::new());
    hands.press((5, 4));
    assert_eq!(hands.deeds(), ["choose-bite-target"]);
    let game = hands.rig.show.live();
    assert!(game.pending.is_none());
    assert!(game.players[2].is(Status::Prone));
    assert!(game.players[1].is(Status::Active));
    assert_eq!(hands.count("actionMustBeRedeclared"), 1);
}

#[test]
fn zap_needs_an_offered_player_and_fireball_can_land_on_an_empty_square() {
    let hands = Hands::on(&[(OURS, (4, 4)), FAR], |game| {
        game.pending = Some(Pending::Inducement(InducementQuestion {
            kind: ChoiceKind::SportsWizard,
            chooser: TeamId::FIRST,
            players: vec![player(1)],
            stats: None,
            skills: None,
            item: None,
            spells: Some(vec![Spell::Zap, Spell::Fireball]),
            optional: true,
        }));
    });
    let sent = Rc::new(RefCell::new(Vec::new()));
    let log = Rc::clone(&sent);
    hands.rig.show.set_desk(move |command| {
        if let Command::ChooseInducement(answer) = command {
            log.borrow_mut()
                .push((answer.spell, answer.player, answer.x, answer.y));
        }
    });
    let aim = |spell| {
        hands.send(&Event::WizardTargeting(WizardTargeting {
            spell: Some(spell),
        }));
    };
    aim(Spell::Zap);
    hands.press((4, 4));
    hands.press((3, 4));
    hands.press(FAR.1);
    aim(Spell::Fireball);
    hands.hover((0, 0));
    hands.press((0, 0));
    assert_eq!(
        sent.take(),
        [
            (Some(Spell::Zap), Some(player(1)), None, None),
            (Some(Spell::Fireball), None, Some(0), Some(0)),
        ]
    );
}
