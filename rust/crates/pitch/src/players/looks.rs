use alloc::{
    borrow::ToOwned as _,
    collections::BTreeMap,
    format,
    string::{String, ToString as _},
    vec::Vec,
};

use domain::{json::Json, state::player::Player};

use crate::{
    figures::{Figure, Figures, LookOption, index_of},
    show::Kit,
};

const BASE: &str = "base";
const BODY: &str = "body";
const SHADE: &str = "~shade";

pub(crate) type Appearance = BTreeMap<String, String>;

#[derive(Clone, Debug, PartialEq, Eq)]
pub(crate) struct Look {
    pub model: String,
    pub body: String,
    pub layers: Vec<String>,
    pub shades: Vec<String>,
    pub kit: Kit,
}

impl Look {
    #[must_use]
    pub(crate) fn texture_key(&self) -> String {
        let Self {
            model,
            body,
            layers,
            kit,
            ..
        } = self;
        let layers = layers.join("+");
        let (primary, secondary) = (kit.primary, kit.secondary);
        format!("look:{model}:{body}:{layers}:{primary:x}-{secondary:x}:match")
    }
}

struct Dice(u32);

impl Dice {
    fn seeded(seed: &str) -> Self {
        let hash = seed.encode_utf16().fold(2_166_136_261_u32, |hash, unit| {
            (hash ^ u32::from(unit)).wrapping_mul(16_777_619)
        });
        Self(hash.max(1))
    }

    fn next(&mut self) -> f64 {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 17;
        self.0 ^= self.0 << 5;
        f64::from(self.0) / 4_294_967_296.0
    }

    fn pick<'a>(&mut self, option: &'a LookOption) -> &'a str {
        let length = u32::try_from(option.values.len()).unwrap_or(0);
        let place = index_of(self.next() * f64::from(length));
        let chosen = usize::try_from(place)
            .ok()
            .and_then(|place| option.values.get(place));
        chosen.map_or_else(|| first_value(option), String::as_str)
    }
}

fn first_value(option: &LookOption) -> &str {
    option.values.first().map_or("", String::as_str)
}

fn rolled(options: &[LookOption], seed: &str) -> Appearance {
    let mut dice = Dice::seeded(seed);
    options
        .iter()
        .map(|option| (option.name.clone(), dice.pick(option).to_owned()))
        .collect()
}

fn text<'a>(player: &'a Player, key: &str) -> Option<&'a str> {
    player.rest.get(key).and_then(Json::text)
}

fn saved_appearance(player: &Player) -> Option<Appearance> {
    let saved = player.rest.get("appearance")?.record()?;
    let parts = saved
        .iter()
        .filter_map(|(name, value)| Some((name.clone(), value.text()?.to_owned())));
    Some(parts.collect())
}

fn appearance_of(player: &Player, options: &[LookOption]) -> Option<Appearance> {
    let saved = saved_appearance(player);
    let Some(body) = options.first() else {
        return saved;
    };
    let is_known = saved
        .as_ref()
        .and_then(|saved| saved.get(BODY))
        .is_some_and(|wanted| body.values.contains(wanted));
    if is_known {
        return saved;
    }
    let rolled = rolled(options, &player.card.key);
    let Some(mut saved) = saved else {
        return Some(rolled);
    };
    let body = rolled.get(BODY).cloned().unwrap_or_default();
    saved.insert(BODY.to_owned(), body);
    Some(saved)
}

fn chosen<'a>(option: &'a LookOption, appearance: &'a Appearance) -> &'a str {
    let wanted = appearance.get(&option.name);
    wanted
        .filter(|wanted| option.values.contains(wanted))
        .map_or_else(|| first_value(option), String::as_str)
}

fn body_of(figure: &Figure, appearance: &Appearance) -> String {
    let wanted = figure
        .options
        .first()
        .map(|option| chosen(option, appearance));
    let build = wanted
        .and_then(|name| figure.build(name))
        .or_else(|| figure.builds.first());
    build.map_or_else(String::new, |build| build.name.clone())
}

pub(crate) struct Wardrobe<'a> {
    pub figures: &'a Figures,
    pub roster: &'a str,
    pub kit: Kit,
}

pub(crate) struct Outfit {
    pub look: Look,
    pub grip_body: Option<String>,
}

impl Wardrobe<'_> {
    #[must_use]
    pub(crate) fn dress(&self, player: &Player) -> Outfit {
        let roster = text(player, "artRoster").unwrap_or(self.roster);
        let position = text(player, "artPosition").unwrap_or(&player.card.position);
        let model = self.figures.model_for(roster, position);
        let figure = self.figures.figure(model);
        let appearance = appearance_of(player, &figure.options);
        let grip_body = appearance
            .as_ref()
            .and_then(|appearance| appearance.get(BODY))
            .cloned();
        let look = self.look(model, &figure, &appearance.unwrap_or_default());
        Outfit { look, grip_body }
    }

    fn look(&self, model: &str, figure: &Figure, appearance: &Appearance) -> Look {
        let body = body_of(figure, appearance);
        let available = figure
            .build(&body)
            .map_or(&[][..], |build| build.layers.as_slice());
        let parts: Vec<String> = figure
            .options
            .iter()
            .skip(1)
            .map(|option| format!("{}.{}", option.name, chosen(option, appearance)))
            .filter(|layer| available.contains(layer))
            .collect();
        let shades = parts
            .iter()
            .map(|layer| format!("{layer}{SHADE}"))
            .filter(|layer| available.contains(layer))
            .collect();
        let layers = [BASE.to_string()].into_iter().chain(parts).collect();
        Look {
            model: model.to_owned(),
            body,
            layers,
            shades,
            kit: self.kit,
        }
    }
}
