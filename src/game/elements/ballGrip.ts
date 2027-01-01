import barrow from "./barrowGrips.json";
import chaosImp from "./chaosImpGrips.json";
import gnoblar from "./gnoblarGrips.json";
import golem from "./golemGrips.json";
import kurnous from "./kurnousGrips.json";
import mahrak from "./mahrakGrips.json";
import malaldae from "./malaldaeGrips.json";
import slaanesh from "./slaaneshGrips.json";
import slayer from "./slayerGrips.json";
import tinkers from "./tinkerGrips.json";
import were from "./wereGrips.json";
import bhagar from "./bhagarGrips.json";
import career from "./careerGrips.json";
import clanMordkin from "./clanMordkinGrips.json";
import dryad from "./dryadGrips.json";
import dustGoblin from "./dustGoblinGrips.json";
import elementalAir from "./elementalAirGrips.json";
import elementalEarth from "./elementalEarthGrips.json";
import elementalFire from "./elementalFireGrips.json";
import elementalWater from "./elementalWaterGrips.json";
import engineers from "./engineersGrips.json";
import kithband from "./eonirKithbandGrip.json";
import strider from "./eonirStriderGrip.json";
import treekin from "./eonirTreekinGrip.json";
import ethereal from "./etherealGrips.json";
import fiannaFimm from "./fiannaFimmGrip.json";
import fimirLesserDaemon from "./fimirLesserDaemonGrip.json";
import fimmWarrior from "./fimmWarriorGrip.json";
import hillGoblin from "./hillGoblinGrips.json";
import hung from "./hungGrips.json";
import isha from "./ishaGrips.json";
import kingdomOfInd from "./kingdomOfIndGrips.json";
import lahmianGuard from "./lahmianGuardGrip.json";
import lahmianRetainer from "./lahmianRetainerGrip.json";
import lahmianVampire from "./lahmianVampireGrip.json";
import lumbria from "./lumbriaGrips.json";
import lybaras from "./lybarasGrips.json";
import malal from "./malalGrips.json";
import nautican from "./nauticanGrips.json";
import ninjafling from "./ninjaflingGrips.json";
import nippon from "./nipponGrips.json";
import nuln from "./nulnGrips.json";
import nurgled from "./nurgledGrips.json";
import pogoer from "./pogoerGrips.json";
import rasetra from "./rasetraGrips.json";
import savageOrc from "./savageOrcGrips.json";
import simyin from "./simyinGrips.json";
import skullback from "./skullbackGrip.json";
import skink from "./skinkGrips.json";
import slann from "./slannGrips.json";
import snakemen from "./snakemenGrips.json";
import squig from "./squigGrips.json";
import treemenSpite from "./treemenSpiteGrip.json";
import treemenTreeman from "./treemenTreemanGrip.json";
import tzeentchDaemons from "./tzeentchDaemonGrips.json";
import undeadPirates from "./undeadPiratesGrips.json";
import vonCarsteinThrall from "./vonCarsteinThrallGrip.json";
import vonCarsteinVampire from "./vonCarsteinVampireGrip.json";
import werewolfLineman from "./werewolfLinemanGrip.json";
import werewolfRaker from "./werewolfRakerGrip.json";
import zoat from "./zoatGrip.json";
import zoatJuven from "./zoatJuvenGrip.json";

type Sockets = Readonly<Record<string, readonly number[]>>;

export const PASS_GRIP_MODELS: ReadonlySet<string> = new Set([
  "barrow_simulacra", "barrow_wicker_man",
  "chaos_imp_seesaw",
  "giant_hand", "patchwork_man", "tailor_flesh_golem", "tailor_zombie",
  "giant_slayer", "slayer", "slayer_lineman", "slayer_runner",
  "gnoblar_fighter", "gnoblar_piggyback", "gnoblar_trapper", "manbiter", "maneater",
  "gnome_blitzer", "gnome_bombardier", "gnome_contraption", "gnome_guard", "gnome_runner",
  "golden_host", "jackal_runner", "mahrak_blitz_ra", "mahrak_skeleton_lineman",
  "kurnous_bear", "kurnous_boar", "kurnous_kurnocervus", "kurnous_wild_hunter", "kurnous_wolf",
  "malaldae_drone", "malaldae_harvester",
  "slaanesh_slave", "slaanesh_warrior", "slaangor",
  "were_bear", "were_wolf", "werecat",
  "bhagar_bone_giant", "bhagar_bone_giant_catcher", ...Object.keys(career), "clan_mordkin_warp_runners", "dryad_oak", "dustgoblin_giant", "dustgoblin_scorpion", "dustgoblin_ushabti",
  "elementalair_earth", "elementalair_water", "elementalair_fire", "elementalair_incarnate",
  "elementalearth_earth", "elementalearth_water", "elementalearth_fire", "elementalearth_air", "elementalearth_incarnate",
  "elementalfire_fire", "elementalfire_earth", "elementalfire_water", "elementalfire_air", "elementalfire_incarnate",
  "elementalwater_water", "elementalwater_earth", "elementalwater_fire", "elementalwater_air", "elementalwater_incarnate",
  "engineers_ballzooka", "engineers_bombardier", "engineers_engineer", "engineers_kicker", "engineers_runner",
  "eonir_kithband", "eonir_strider", "eonir_treekin", "ethereal_banshee", "ethereal_cairn_wraith", "hung_darksoul", "hung_lineman", "hung_marauder", "hung_tong", "ind_lineman", "ind_bengal", "kalite", "basilisk", "ganasa", "isha_sister", "isha_naiad", "great_sylph", "sprite",
  "fire_kobold", "hill_goblin", "hill_goblin_blocker", "hill_stone_troll", "troglagob",
  "lahmian_guard", "lahmian_retainer", "lahmian_vampire", "drop_bear", "kangor", "yowie", "malal_renegade", "pogoer",
  "crester", "ignimbrite", "giant_crab", "snakeman", "snake_runner", "mesmer", "constrictor", "lybaras_bomber", "lybaras_scorpion", "lybaras_skeleton", "lybaras_stalker",
  "kamikaze_halfling", "ninjafling_foo_statue", "ninjafling_halfling", "ninjafling_komusubi", "ninjafling_ninja",
  "nippon_ashigaru", "nippon_samurai", "nippon_ninja", "warrior_monk", "ape_bonobo", "ape_chimpanzee", "ape_orangutan", "ape_silverback", "simyin_gorilla",
  "nuln_blunderbuss", "nuln_catcher", "nuln_lineman", "nuln_pigeon_bomber",
  "nurgled_nurgling", "nurgled_plaguebearer", "nurgled_great_unclean_one",
  "rasetra_kroq_ra", "rasetra_skeleton", "rasetra_throw_ra", "saurus_skeleton", "slann_frog_blitzer", "slann_frog_catcher", "slann_kroxigor", "slann_lineman",
  "savage_orc_blitzer", "savage_orc_blocker", "savage_orc_lineman", "savage_river_troll", "savage_troglodyte",
  "kroxigor_ancient", "red_crested_skink", "secret_skink_chameleon", "secret_skink_kroxigor", "secret_skink_runner",
  "secret_squig_herder", "secret_squig_hopper",
  "tzeentchd_blue_horror", "tzeentchd_lord_of_change", "tzeentchd_pink_horror",
  "syreen", "undead_pirates_hulk", "undead_pirates_skeleton", "undead_pirates_vampire_lord", "undead_pirates_zombie",
  "von_carstein_thrall", "von_carstein_vampire", "werewolf_lineman", "werewolf_raker",
]);

const GRIPS: Readonly<Record<string, Sockets>> = {
  ...barrow,
  ...chaosImp,
  ...gnoblar,
  ...golem,
  ...kurnous,
  ...mahrak,
  ...malaldae,
  ...slaanesh,
  ...slayer,
  ...tinkers,
  ...were,
  ...bhagar,
  ...career,
  ...clanMordkin,
  ...dryad,
  ...dustGoblin,
  ...elementalAir,
  ...elementalEarth,
  ...elementalFire,
  ...elementalWater,
  ...engineers,
  eonir_kithband: kithband,
  eonir_strider: strider,
  eonir_treekin: treekin,
  ...ethereal,
  fianna_fimm: fiannaFimm,
  fimir_lesser_daemon: fimirLesserDaemon,
  fimm_warrior: fimmWarrior,
  ...hillGoblin,
  ...hung,
  ...isha,
  ...kingdomOfInd,
  lahmian_guard: lahmianGuard,
  lahmian_retainer: lahmianRetainer,
  lahmian_vampire: lahmianVampire,
  ...lumbria,
  ...lybaras,
  ...malal,
  ...nautican,
  ...ninjafling,
  ...nippon,
  ...nuln,
  ...nurgled,
  ...pogoer,
  ...rasetra,
  ...savageOrc,
  ...simyin,
  skullback_spider: skullback,
  ...skink,
  ...slann,
  ...snakemen,
  ...squig,
  treemen_spite: treemenSpite,
  treemen_treeman: treemenTreeman,
  ...tzeentchDaemons,
  ...undeadPirates,
  von_carstein_thrall: vonCarsteinThrall,
  von_carstein_vampire: vonCarsteinVampire,
  werewolf_lineman: werewolfLineman,
  werewolf_raker: werewolfRaker,
  zoat,
  zoat_juven: zoatJuven,
};

export function ballGrip(model: string, frame: string, body?: string) {
  const split = frame.lastIndexOf("/");
  const sockets = body === "f" ? GRIPS[model + "/f"] ?? GRIPS[model] : GRIPS[model];
  const samples = sockets?.[frame.slice(0, split)];
  const index = Number(frame.slice(split + 1)) * 2;
  const x = samples?.[index];
  const y = samples?.[index + 1];
  return x === undefined || y === undefined ? undefined : { x, y };
}
