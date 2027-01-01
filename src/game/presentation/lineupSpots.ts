const LINEUP_SPOTS = [
  { x: 54, foot: 86, height: 80 },
  { x: 110, foot: 82, height: 76 },
  { x: 166, foot: 86, height: 80 },
  { x: 33, foot: 112, height: 91 },
  { x: 83, foot: 121, height: 100 },
  { x: 138, foot: 121, height: 100 },
  { x: 187, foot: 112, height: 91 },
] as const;

const ULRIC_SPOTS = [
  { x: 58, foot: 77, height: 65 },
  { x: 110, foot: 73, height: 65 },
  { x: 162, foot: 77, height: 65 },
  { x: 46, foot: 112, height: 68 },
  { x: 89, foot: 121, height: 68 },
  { x: 131, foot: 121, height: 68 },
  { x: 174, foot: 112, height: 68 },
] as const;

const MORDKIN_SPOTS = [
  { x: 72, foot: 91, height: 88 },
  { x: 150, foot: 91, height: 88 },
  { x: 112, foot: 109, height: 64 },
  { x: 42, foot: 116, height: 64 },
  { x: 86, foot: 123, height: 64 },
  { x: 138, foot: 123, height: 64 },
  { x: 180, foot: 116, height: 64 },
] as const;

const MOULDER_SPOTS = [
  { x: 62, foot: 84, height: 79 },
  { x: 133, foot: 84, height: 79 },
  { x: 183, foot: 78, height: 57 },
  { x: 41, foot: 114, height: 60 },
  { x: 90, foot: 123, height: 60 },
  { x: 139, foot: 123, height: 60 },
  { x: 185, foot: 116, height: 46 },
] as const;

const SKRYRE_SPOTS = [
  { x: 45, foot: 71, height: 64 },
  { x: 109, foot: 69, height: 64 },
  { x: 173, foot: 71, height: 64 },
  { x: 41, foot: 116, height: 58 },
  { x: 87, foot: 118, height: 58 },
  { x: 133, foot: 120, height: 58 },
  { x: 179, foot: 122, height: 58 },
] as const;

const DAEMONSMITH_SPOTS = [
  { x: 54, foot: 86, height: 80 },
  { x: 110, foot: 82, height: 76 },
  { x: 166, foot: 86, height: 80 },
  { x: 37, foot: 112, height: 91 },
  { x: 85, foot: 121, height: 100 },
  { x: 135, foot: 121, height: 100 },
  { x: 183, foot: 112, height: 91 },
] as const;

const DUSTGOBLIN_SPOTS = [
  { x: 56, foot: 76, height: 70 },
  { x: 110, foot: 73, height: 67 },
  { x: 166, foot: 76, height: 70 },
  { x: 33, foot: 122, height: 52 },
  { x: 84, foot: 123, height: 47 },
  { x: 138, foot: 123, height: 47 },
  { x: 190, foot: 122, height: 47 },
] as const;

const BHAGAR_SPOTS = [
  { x: 56, foot: 78, height: 75 },
  { x: 122, foot: 76, height: 72 },
  { x: 184, foot: 78, height: 60 },
  { x: 33, foot: 122, height: 45 },
  { x: 84, foot: 123, height: 45 },
  { x: 138, foot: 123, height: 45 },
  { x: 189, foot: 122, height: 45 },
] as const;

const KHORNED_SPOTS = [
  { x: 110, foot: 108, height: 104 },
  { x: 46, foot: 84, height: 70 },
  { x: 174, foot: 84, height: 70 },
  { x: 30, foot: 114, height: 68 },
  { x: 74, foot: 123, height: 74 },
  { x: 146, foot: 123, height: 74 },
  { x: 190, foot: 114, height: 68 },
] as const;

const MALALDAE_SPOTS = [
  { x: 110, foot: 105, height: 101 },
  { x: 55, foot: 81, height: 64 },
  { x: 165, foot: 81, height: 64 },
  { x: 78, foot: 122, height: 62 },
  { x: 142, foot: 122, height: 62 },
  { x: 27, foot: 115, height: 58 },
  { x: 193, foot: 115, height: 58 },
] as const;

const NURGLED_SPOTS = [
  { x: 110, foot: 108, height: 104 },
  { x: 46, foot: 84, height: 70 },
  { x: 174, foot: 84, height: 70 },
  { x: 34, foot: 114, height: 68 },
  { x: 76, foot: 123, height: 74 },
  { x: 144, foot: 123, height: 74 },
  { x: 186, foot: 114, height: 68 },
] as const;

const TZEENTCHD_SPOTS = [
  { x: 110, foot: 108, height: 104 },
  { x: 46, foot: 84, height: 70 },
  { x: 174, foot: 84, height: 70 },
  { x: 38, foot: 114, height: 68 },
  { x: 78, foot: 123, height: 74 },
  { x: 142, foot: 123, height: 74 },
  { x: 182, foot: 114, height: 68 },
] as const;

const HORROR_SPOTS = [
  { x: 107, foot: 106, height: 103 },
  { x: 41, foot: 76, height: 70 },
  { x: 179, foot: 78, height: 72 },
  { x: 34, foot: 113, height: 68 },
  { x: 73, foot: 123, height: 74 },
  { x: 147, foot: 123, height: 74 },
  { x: 186, foot: 113, height: 68 },
] as const;

const SPIDER_SPOTS = [
  { x: 110, foot: 87, height: 82 },
  { x: 46, foot: 79, height: 60 },
  { x: 174, foot: 79, height: 60 },
  { x: 35, foot: 114, height: 46 },
  { x: 85, foot: 122, height: 52 },
  { x: 135, foot: 122, height: 52 },
  { x: 185, foot: 114, height: 46 },
] as const;

const WIDE_SPOTS = [
  { x: 110, foot: 84, height: 76 },
  { x: 52, foot: 80, height: 66 },
  { x: 168, foot: 80, height: 66 },
  { x: 38, foot: 114, height: 56 },
  { x: 86, foot: 121, height: 62 },
  { x: 134, foot: 121, height: 62 },
  { x: 182, foot: 114, height: 56 },
] as const;

const NAUTICAN_SPOTS = [
  { x: 110, foot: 88, height: 72 },
  { x: 49, foot: 76, height: 54 },
  { x: 174, foot: 80, height: 66 },
  { x: 30, foot: 114, height: 62 },
  { x: 75, foot: 123, height: 62 },
  { x: 145, foot: 123, height: 62 },
  { x: 190, foot: 114, height: 62 },
] as const;

const SNAKEMEN_SPOTS = [
  { x: 110, foot: 107, height: 88 },
  { x: 48, foot: 84, height: 72 },
  { x: 172, foot: 84, height: 72 },
  { x: 45, foot: 115, height: 68 },
  { x: 86, foot: 123, height: 74 },
  { x: 132, foot: 123, height: 74 },
  { x: 175, foot: 117, height: 60 },
] as const;

const SPOTS_BY_PREFIX = [
  ["barrow_", WIDE_SPOTS],
  ["bhagar_", BHAGAR_SPOTS],
  ["skullback_spider", SPIDER_SPOTS],
  ["spider_hatchling", SPIDER_SPOTS],
  ["giant_spider", SPIDER_SPOTS],
  ["gigantic_spider", SPIDER_SPOTS],
  ["ape_bonobo", TZEENTCHD_SPOTS],
  ["clan_moulder_", MOULDER_SPOTS],
  ["clan_skryre_", SKRYRE_SPOTS],
  ["daemonsmith_", DAEMONSMITH_SPOTS],
  ["drop_bear", TZEENTCHD_SPOTS],
  ["dryad_", DAEMONSMITH_SPOTS],
  ["dustgoblin_", DUSTGOBLIN_SPOTS],
  ["engineers_", DAEMONSMITH_SPOTS],
  ["eonir_", TZEENTCHD_SPOTS],
  ["elementalair_", TZEENTCHD_SPOTS],
  ["elementalearth_", TZEENTCHD_SPOTS],
  ["elementalfire_", TZEENTCHD_SPOTS],
  ["elementalwater_", TZEENTCHD_SPOTS],
  ["ethereal_", TZEENTCHD_SPOTS],
  ["gnoblar_", TZEENTCHD_SPOTS],
  ["manbiter", TZEENTCHD_SPOTS],
  ["maneater", TZEENTCHD_SPOTS],
  ["gnome_blitzer", TZEENTCHD_SPOTS],
  ["gnome_bombardier", TZEENTCHD_SPOTS],
  ["gnome_contraption", TZEENTCHD_SPOTS],
  ["gnome_guard", TZEENTCHD_SPOTS],
  ["gnome_runner", TZEENTCHD_SPOTS],
  ["ind_", WIDE_SPOTS],
  ["isha_", TZEENTCHD_SPOTS],
  ["khorned_", KHORNED_SPOTS],
  ["kurnous_", TZEENTCHD_SPOTS],
  ["lybaras_", TZEENTCHD_SPOTS],
  ["mahrak_", TZEENTCHD_SPOTS],
  ["golden_host", TZEENTCHD_SPOTS],
  ["jackal_runner", TZEENTCHD_SPOTS],
  ["malal_beast", TZEENTCHD_SPOTS],
  ["malal_renegade", TZEENTCHD_SPOTS],
  ["malaldae_", MALALDAE_SPOTS],
  ["nurgled_", NURGLED_SPOTS],
  ["rasetra_", TZEENTCHD_SPOTS],
  ["savage_", TZEENTCHD_SPOTS],
  ["slaanesh_", TZEENTCHD_SPOTS],
  ["slaangor", TZEENTCHD_SPOTS],
  ["slaaneshd_", KHORNED_SPOTS],
  ["secret_skink_", TZEENTCHD_SPOTS],
  ["red_crested_skink", TZEENTCHD_SPOTS],
  ["kroxigor_ancient", TZEENTCHD_SPOTS],
  ["slann_frog_", TZEENTCHD_SPOTS],
  ["slann_kroxigor", TZEENTCHD_SPOTS],
  ["slann_lineman", TZEENTCHD_SPOTS],
  ["slayer", TZEENTCHD_SPOTS],
  ["giant_slayer", TZEENTCHD_SPOTS],
  ["doom_seeker", TZEENTCHD_SPOTS],
  ["cave_squig", SKRYRE_SPOTS],
  ["mangler_squig", SKRYRE_SPOTS],
  ["secret_giant_cave_squig", SKRYRE_SPOTS],
  ["secret_squig_herder", SKRYRE_SPOTS],
  ["secret_squig_hopper", SKRYRE_SPOTS],
  ["squig_gobba", SKRYRE_SPOTS],
  ["tzeentchd_", HORROR_SPOTS],
  ["crester", NAUTICAN_SPOTS],
  ["giant_crab", NAUTICAN_SPOTS],
  ["ignimbrite", NAUTICAN_SPOTS],
  ["constrictor", SNAKEMEN_SPOTS],
  ["mesmer", SNAKEMEN_SPOTS],
  ["snake_runner", SNAKEMEN_SPOTS],
  ["snakeman", SNAKEMEN_SPOTS],
  ["ulric_", ULRIC_SPOTS],
  ["undead_pirates_", TZEENTCHD_SPOTS],
  ["syreen", TZEENTCHD_SPOTS],
  ["clan_mordkin_", MORDKIN_SPOTS],
  ["fianna_fimm", WIDE_SPOTS],
  ["fimir_lesser_daemon", WIDE_SPOTS],
  ["fimm_warrior", WIDE_SPOTS],
  ["werecat", TZEENTCHD_SPOTS],
  ["were_", TZEENTCHD_SPOTS],
  ["giant_hand", WIDE_SPOTS],
  ["patchwork_man", WIDE_SPOTS],
  ["tailor_", WIDE_SPOTS],
  ["werewolf_", WIDE_SPOTS],
  ["zoat", WIDE_SPOTS],
] as const;

export function lineupSpots(model: string | undefined) {
  if (!model || model === "ulric_priest") return LINEUP_SPOTS;
  return SPOTS_BY_PREFIX.find(([prefix]) => model.startsWith(prefix))?.[1] ?? LINEUP_SPOTS;
}
