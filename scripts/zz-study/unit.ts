import { createHash } from "node:crypto";
import { BUDGETS, createSearchCoach, withoutDeadline } from "SRC/src/simulation/ai/search";
import { gameTypeRules } from "SRC/src/game/variants/gameTypeRules";
import { playStudyGame } from "SRC/scripts/coach/catalogue-study/play";
import { labInventory } from "SRC/scripts/coach/policy-lab/teams";
import { pairLegs } from "SRC/scripts/coach/policy-study/schedule";
const labs = new Map<string, any>();
export async function playGame(gameType: any, unit: number, leg: number, samples: number) {
  let lab = labs.get(gameType); if (!lab) { const variants = labInventory(gameType); labs.set(gameType, (lab = { variants, teams: new Map(variants.map((v) => [v.id, v.team])) })); }
  const { variants, teams } = lab; const n = variants.length; const { venues } = gameTypeRules(gameType);
  const job = pairLegs({ a: variants[(unit * 17) % n], b: variants[(unit * 17 + 5 + (unit % 11)) % n], pair: `u${unit}`, seed: 60400 + unit }, { smoke: false, seedBase: 0, receivingBalance: false })[leg]!;
  const teamsOf = [structuredClone(teams.get(job.variantIds[0])), structuredClone(teams.get(job.variantIds[1]))];
  const hard = () => createSearchCoach({ budget: samples > 0 ? { ...withoutDeadline(BUDGETS.hard), samples } : { ...withoutDeadline(BUDGETS.legend), samples: -samples } });
  const c0 = process.cpuUsage();
  const { ms, ...kept } = (await playStudyGame({ ...job, inducements: true, format: { gameType, venue: venues[unit % venues.length] ?? venues[0] } } as any, "zz", { teams: teamsOf as any, coaches: [hard(), hard()], trace: false })) as any;
  const c1 = process.cpuUsage(c0); return { cpu: (c1.user + c1.system) / 1000, commands: kept.commands, hash: createHash("sha1").update(JSON.stringify(kept)).digest("hex").slice(0, 12) };
}
