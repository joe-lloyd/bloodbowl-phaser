use alloc::{rc::Rc, string::String, vec::Vec};

use domain::{
    commands::{ChooseInducement, Command},
    ids::PlayerId,
    inducements::potion_tables::Potion,
    rules::team_value::player_value,
    skill::Skill,
    square::Square,
    state::{
        inducements::Souvenir,
        player::Player,
        questions::{ChoiceKind, InducementQuestion, Spell},
        words::Stat,
    },
};

use crate::{
    activation_context::{Context, ContextArgs, context},
    available::ListedActions,
    board::Board,
    candidates::Candidate,
    decision_picks::first,
    healing_choices::potion_patient,
    player_worth::Valuer,
    prayer_choices::{Gift, intensive_training, iron_man, knuckle_dusters, worthiest, you_dope},
    weights::Weights,
    wizard_choices::{Cast, novice_wizard, sports_wizard},
};

#[derive(Clone, Copy, Debug, Default, PartialEq)]
struct Pick<'p> {
    player: Option<PlayerId>,
    skill: Option<&'p str>,
    stat: Option<Stat>,
    spell: Option<Spell>,
    x: Option<i32>,
    y: Option<i32>,
}

impl<'p> From<&'p Player> for Pick<'p> {
    fn from(player: &'p Player) -> Self {
        Self {
            player: Some(player.id),
            ..Self::default()
        }
    }
}

impl<'p> From<Gift<'p>> for Pick<'p> {
    fn from(gift: Gift<'p>) -> Self {
        Self {
            stat: gift.stat,
            skill: gift.skill,
            ..gift.player.into()
        }
    }
}

impl From<Cast> for Pick<'_> {
    fn from(cast: Cast) -> Self {
        let Cast {
            player,
            spell,
            skill,
            at,
            ..
        } = cast;
        Self {
            player,
            skill,
            stat: None,
            spell,
            x: at.map(Square::column),
            y: at.map(Square::row),
        }
    }
}

fn most<'p>(players: &[&'p Player], score: impl Fn(&Player) -> f64) -> Option<&'p Player> {
    let rated = players.iter().map(|player| (*player, score(player)));
    rated
        .reduce(|best, next| if next.1 > best.1 { next } else { best })
        .map(|(player, _)| player)
}

fn most_valuable(player: &Player) -> f64 {
    f64::from(player_value(player)) / 1_000_000.0
}

fn does_handle_ball(player: &Player) -> bool {
    player.has(Skill::SureHands) || player.has(Skill::Catch)
}

fn throwing_fit(player: &Player) -> f64 {
    if player.stats.pa > 0 {
        10.0 - f64::from(player.stats.pa)
    } else {
        -10.0
    }
}

fn souvenir_fit(souvenir: Souvenir, player: &Player) -> f64 {
    let stat = |stat| f64::from(player.stats.get(stat));
    let agility = 7.0 - stat(Stat::Ag);
    let handles = f64::from(u8::from(does_handle_ball(player)));
    match souvenir {
        Souvenir::SportsSandals => stat(Stat::Ma),
        Souvenir::SuntanLotion => stat(Stat::Ma) + 2.0 * agility,
        Souvenir::Thong => stat(Stat::St) + stat(Stat::Av),
        Souvenir::Sunglasses => throwing_fit(player),
        Souvenir::Bottle => 10.0 - stat(Stat::St),
        Souvenir::PukaShellNecklace => most_valuable(player),
        Souvenir::StickyBun => 3.0 * handles + agility + stat(Stat::Ma) / 2.0,
        Souvenir::Gatorcade => 2.0 * stat(Stat::St) - 10.0 * handles,
    }
}

fn souvenir<'p>(players: &[&'p Player], item: Option<&str>) -> Option<&'p Player> {
    match item.and_then(Souvenir::from_word) {
        Some(souvenir) => most(players, |player| souvenir_fit(souvenir, player)),
        None => most(players, most_valuable),
    }
}

struct Chooser<'b, 'a> {
    board: &'b Rc<Board<'a>>,
    w: &'b Rc<Weights>,
    pending: &'b InducementQuestion,
}

impl<'b, 'a> Chooser<'b, 'a> {
    fn valuer(&self) -> Valuer<'b, 'a> {
        Valuer {
            board: self.board,
            w: self.w,
        }
    }

    fn players(&self) -> Vec<&'a Player> {
        self.pending
            .players
            .iter()
            .filter_map(|player| self.board.game.find(*player))
            .collect()
    }

    fn drinker(&self) -> Option<&'a Player> {
        let potion = Potion::ALL
            .into_iter()
            .find(|potion| potion.choice() == self.pending.kind)?;
        potion_patient(self.valuer(), &self.players(), potion)
    }

    fn trained(&self) -> Option<Gift<'b>> {
        let player = *self.players().first()?;
        let skills = self.pending.skills.iter().flatten().map(String::as_str);
        intensive_training(self.valuer(), player, skills)
    }

    fn casting(&self, spells: fn(&Context, &[PlayerId]) -> Option<Cast>) -> Option<Pick<'b>> {
        let available = ListedActions::default().into();
        let (board, w) = (Rc::clone(self.board), Rc::clone(self.w));
        spells(
            &context(ContextArgs {
                board,
                w,
                available,
                skill_plans: true,
            }),
            &self.pending.players,
        )
        .map(Pick::from)
    }

    fn pick(&self) -> Option<Pick<'b>> {
        let (v, pending) = (self.valuer(), self.pending);
        let stats = || pending.stats.as_deref().unwrap_or_default();
        match pending.kind {
            ChoiceKind::MagicPotion
            | ChoiceKind::LesserMagicPotion
            | ChoiceKind::SuperiorMagicPotion => self.drinker().map(Pick::from),
            ChoiceKind::Souvenir => {
                souvenir(&self.players(), pending.item.as_deref()).map(Pick::from)
            }
            ChoiceKind::YouDope => you_dope(v, &self.players(), stats()).map(Pick::from),
            ChoiceKind::Hangover | ChoiceKind::TeamCaptain => {
                worthiest(v, &self.players()).map(Pick::from)
            }
            ChoiceKind::IronMan => iron_man(v, &self.players()).map(Pick::from),
            ChoiceKind::KnuckleDusters => knuckle_dusters(&self.players()).map(Pick::from),
            ChoiceKind::IntensiveTraining => self.trained().map(Pick::from),
            ChoiceKind::SportsWizard => self.casting(sports_wizard),
            ChoiceKind::NoviceWizard => self.casting(novice_wizard),
        }
    }
}

fn is_same<T: Copy + PartialEq>(wanted: Option<T>, offered: Option<T>) -> bool {
    wanted.is_none() || wanted == offered
}

fn does_match(command: &ChooseInducement, wanted: Option<Pick>) -> bool {
    let Some(wanted) = wanted else {
        return command.player.is_none() && command.spell.is_none();
    };
    is_same(wanted.player, command.player)
        && is_same(wanted.skill, command.skill.as_deref())
        && is_same(wanted.stat, command.stat)
        && is_same(wanted.spell, command.spell)
        && is_same(wanted.x, command.x)
        && is_same(wanted.y, command.y)
}

#[must_use]
pub fn inducement_choice(
    (board, w): (&Rc<Board<'_>>, &Rc<Weights>),
    pending: &InducementQuestion,
    candidates: &[Candidate],
) -> Option<usize> {
    let wanted = Chooser { board, w, pending }.pick();
    first(
        candidates,
        |command| matches!(command, Command::ChooseInducement(choice) if does_match(choice, wanted)),
    )
}
