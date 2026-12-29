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
import nippon from "./nipponGrips.json";
import nurgled from "./nurgledGrips.json";
import pogoer from "./pogoerGrips.json";
import rasetra from "./rasetraGrips.json";
import simyin from "./simyinGrips.json";
import skullback from "./skullbackGrip.json";
import slann from "./slannGrips.json";
import snakemen from "./snakemenGrips.json";
import treemenSpite from "./treemenSpiteGrip.json";
import treemenTreeman from "./treemenTreemanGrip.json";
import tzeentchDaemons from "./tzeentchDaemonGrips.json";
import vonCarsteinThrall from "./vonCarsteinThrallGrip.json";
import vonCarsteinVampire from "./vonCarsteinVampireGrip.json";
import werewolfLineman from "./werewolfLinemanGrip.json";
import werewolfRaker from "./werewolfRakerGrip.json";
import zoat from "./zoatGrip.json";
import zoatJuven from "./zoatJuvenGrip.json";

type Sockets = Readonly<Record<string, readonly number[]>>;

export const careerModels: readonly string[] = Object.keys(career);

const GRIPS: Readonly<Record<string, Sockets>> = {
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
  ...nippon,
  ...nurgled,
  ...pogoer,
  ...rasetra,
  ...simyin,
  skullback_spider: skullback,
  ...slann,
  ...snakemen,
  treemen_spite: treemenSpite,
  treemen_treeman: treemenTreeman,
  ...tzeentchDaemons,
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
