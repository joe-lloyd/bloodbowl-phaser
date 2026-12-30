const PALETTES: &str = include_str!("../../../../data/palettes.txt");

pub(super) fn classic_palette(model: &str) -> Option<&'static str> {
    PALETTES.lines().find_map(|line| {
        let (models, palette) = line.split_once('\t')?;
        let is_known = models.split(',').any(|known| known == model);
        is_known.then_some(palette)
    })
}
