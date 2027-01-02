use std::{collections::BTreeMap, sync::OnceLock};

use domain::json::{Json, Record};
use pitch::{
    figures::{Build, Clip, Facing, Figure, Figures, Landing, LookOption, Positions, Sockets},
    stage::Point,
};

use crate::text::parse;

const FIGURES: &str = include_str!("../../../data/figures.txt");
const STUNTS: [(&str, &str); 3] = [
    ("kick", include_str!("../../../data/kicks.txt")),
    ("loop", include_str!("../../../data/loops.txt")),
    ("plant", include_str!("../../../data/plants.txt")),
];
const POSITIONS: &str = "positions";

fn lines() -> &'static BTreeMap<&'static str, &'static str> {
    static LINES: OnceLock<BTreeMap<&str, &str>> = OnceLock::new();
    LINES.get_or_init(|| {
        let lines = FIGURES.lines();
        lines.filter_map(|line| line.split_once('\t')).collect()
    })
}

fn number(json: &Json) -> Option<f64> {
    if let Json::Real(value) = json {
        return Some(*value);
    }
    json.whole()
        .and_then(|whole| i32::try_from(whole).ok())
        .map(f64::from)
}

fn numbers(json: Option<&Json>) -> Vec<f64> {
    let list = json.and_then(Json::list).unwrap_or_default();
    list.iter().filter_map(number).collect()
}

fn words(json: &Json) -> Vec<String> {
    let list = json.list().unwrap_or_default();
    let words = list.iter().filter_map(Json::text);
    words.map(str::to_owned).collect()
}

fn point(values: &[f64]) -> Point {
    match values {
        [x, y, ..] => Point::new(*x, *y),
        [..] => Point::default(),
    }
}

fn named(json: Option<&Json>) -> impl Iterator<Item = (&str, &Json)> {
    let list = json.and_then(Json::list).unwrap_or_default();
    list.iter().filter_map(|entry| match entry.list()? {
        [name, value] => Some((name.text()?, value)),
        _ => None,
    })
}

fn landing(json: &Json) -> Landing {
    Landing {
        centre: point(&numbers(json.get("centre"))),
        share: numbers(json.get("share")),
        yaw: numbers(json.get("yaw")),
    }
}

fn landings(json: Option<&Json>) -> BTreeMap<Clip, Landing> {
    let clips = json.and_then(Json::record).into_iter().flatten();
    clips
        .filter_map(|(clip, json)| Some((Clip::from_word(clip)?, landing(json))))
        .collect()
}

fn grips(steps: &Json) -> Vec<Point> {
    let mut at = Point::default();
    let steps = numbers(Some(steps));
    let (pairs, _) = steps.as_chunks();
    let along = pairs.iter().map(|[x, y]| {
        at = Point::new(at.x + x, at.y + y);
        Point::new(at.x / 10.0, at.y / 10.0)
    });
    along.collect()
}

fn sockets(json: Option<&Json>) -> Option<Sockets> {
    let sockets = json?.record()?.iter().filter_map(|(name, steps)| {
        let (clip, facing) = name.split_once('/')?;
        let place = (Clip::from_word(clip)?, Facing::from_word(facing)?);
        Some((place, grips(steps)))
    });
    Some(sockets.collect())
}

fn counts(json: Option<&Json>) -> BTreeMap<Clip, u32> {
    let counts = json.and_then(Json::record).into_iter().flatten();
    counts
        .filter_map(|(clip, count)| {
            let count = u32::try_from(count.whole()?).ok()?;
            Some((Clip::from_word(clip)?, count))
        })
        .collect()
}

fn figure(json: &Json) -> Option<Figure> {
    let builds = named(json.get("bodies")).map(|(name, layers)| Build {
        name: name.to_owned(),
        layers: words(layers),
        landings: landings(json.get("landings").and_then(|landings| landings.get(name))),
    });
    let options = named(json.get("options")).map(|(name, values)| LookOption {
        name: name.to_owned(),
        values: words(values),
    });
    Some(Figure {
        frame: number(json.get("frame")?)?,
        anchor: point(&numbers(json.get("anchor"))),
        density: number(json.get("density")?)?,
        idle_fps: number(json.get("idleFps")?)?,
        counts: counts(json.get("animations")),
        options: options.collect(),
        builds: builds.collect(),
        has_pass_grip: matches!(json.get("passGrip"), Some(Json::Flag(true))),
        grips: sockets(json.get("grips")).unwrap_or_default(),
        female_grips: sockets(json.get("femaleGrips")),
        stunts: Vec::new(),
    })
}

fn bodies_in(list: &str, model: &str) -> Vec<String> {
    let bodies = list.lines().find_map(|line| {
        let (name, bodies) = line.split_once(' ')?;
        (name == model).then(|| bodies.split(' ').map(str::to_owned).collect())
    });
    bodies.unwrap_or_default()
}

fn load(model: &str) -> Option<Figure> {
    let line = lines().get(model)?;
    Some(Figure {
        stunts: STUNTS
            .map(|(stunt, list)| (stunt, bodies_in(list, model)))
            .into(),
        ..figure(&parse(line).ok()?)?
    })
}

fn positions() -> Positions {
    let line = lines().get(POSITIONS);
    let rosters = line.and_then(|line| parse(line).ok());
    let rosters: Record = rosters
        .and_then(|rosters| rosters.record().cloned())
        .unwrap_or_default();
    let models = |json: &Json| {
        let models = named(Some(json))
            .filter_map(|(position, model)| Some((position.to_owned(), model.text()?.to_owned())));
        models.collect()
    };
    let rosters = rosters.iter();
    rosters
        .map(|(roster, json)| (roster.clone(), models(json)))
        .collect()
}

#[must_use]
pub fn figures() -> Figures {
    Figures::new(positions(), load)
}

#[cfg(test)]
mod tests {
    use pitch::{
        figures::{Clip, Facing, Pose},
        stage::Point,
    };

    use super::figures;

    #[test]
    fn ninja_flings_release_the_ball_from_their_glove_or_the_statues_jaw() {
        let figures = figures();
        let model = |name| figures.figure(figures.model_for("Ninja Halfling", name));
        let flings = model("Halflings");
        let statue = model("Foo Statue");
        let release = Pose::new(Clip::Pass, Facing::Se, 8);
        assert!(flings.has_pass_grip);
        assert!(statue.has_pass_grip);
        assert!(!figures.figure("skullback_spider").has_pass_grip);
        assert_eq!(
            flings.ball_grip(release, Some("m")),
            Some(Point::new(-4.5, -15.9))
        );
        assert_eq!(
            flings.ball_grip(release, Some("f")),
            Some(Point::new(-3.7, -15.7))
        );
        assert_eq!(
            statue.ball_grip(release, None),
            Some(Point::new(2.1, -18.6))
        );
    }

    #[test]
    fn a_model_knows_which_stunts_each_of_its_bodies_can_do() {
        let figures = figures();
        let stunts = |model: &str, body| figures.figure(model).stunts_of(body);
        assert_eq!(stunts("human_lineman", "f"), ["kick"]);
        assert_eq!(stunts("doom_diver", "m"), ["kick", "loop", "plant"]);
        assert_eq!(stunts("snotling", "x"), ["kick", "plant"]);
        assert_eq!(stunts("bull_centaur", "m").len(), 0);
    }

    #[test]
    fn nuln_and_savage_orc_use_their_own_models_and_throwing_hands() {
        let figures = figures();
        let lineman = figures.model_for("Nuln Engineer", "Linemen");
        let tank = figures.model_for("Nuln Engineer", "Steam Tank");
        let orc = figures.model_for("Savage Orc", "Savage Orc Lineman");
        assert_eq!(lineman, "nuln_lineman");
        assert_eq!(tank, "nuln_steam_tank");
        assert_eq!(orc, "savage_orc_lineman");
        let pass = Pose::new(Clip::Pass, Facing::E, 8);
        let south = Pose::new(Clip::Pass, Facing::S, 8);
        let throw = |model: &str, body| figures.figure(model).ball_grip(south, Some(body));
        assert_eq!(
            figures.figure(lineman).ball_grip(pass, Some("m")),
            Some(Point::new(8.2, -36.2))
        );
        assert_eq!(throw(tank, "m"), None);
        assert_eq!(throw(orc, "f"), Some(Point::new(-19.1, -42.5)));
        assert_eq!(throw(orc, "m"), Some(Point::new(-19.0, -38.4)));
    }

    #[test]
    fn a_figure_keeps_the_numbers_of_its_model() {
        let figures = figures();
        assert_eq!(figures.model_for("Human", "Human Blitzer"), "human_blitzer");
        assert_eq!(figures.model_for("Nobody", "Lineman"), "human_lineman");
        let lineman = figures.figure("human_lineman");
        assert_eq!(lineman.match_frame_names().len(), 1352);
        let grip = |model: &str, pose, body| figures.figure(model).ball_grip(pose, Some(body));
        let idle = Pose::new(Clip::Idle, Facing::S, 3);
        let pass = Pose::new(Clip::Pass, Facing::E, 8);
        assert_eq!(grip("career_ash", idle, "m"), Some(Point::new(-8.5, -18.0)));
        assert_eq!(
            grip("hung_lineman", pass, "f"),
            Some(Point::new(13.9, -37.2))
        );
        assert_eq!(
            grip("hung_lineman", pass, "m"),
            Some(Point::new(15.4, -38.1))
        );
        assert_eq!(grip("human_lineman", idle, "m"), None);
    }
}
