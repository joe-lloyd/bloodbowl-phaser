import fs from "node:fs";
import path from "node:path";
import { gzipSync } from "node:zlib";
import { canonical, fnv1a, stateChecksum } from "../../src/headless/checksum";
import { HeadlessGame, tick } from "../../src/headless/HeadlessGame";
import { activateStateFormat } from "../../src/game/variants/activeMatch";
import { planMatches } from "../../src/simulation/commands/run";
import { createSimGame, runMatch } from "../../src/simulation/runMatch";
import { RosterName } from "../../src/types/Team";
import { SkillType, getSkill } from "../../src/types/Skills";

const GRANTS: any[] = [
  "Stab","Chainsaw","Breathe Fire","Monstrous Mouth","Projectile Vomit","Hypnotic Gaze","Ball & Chain",
  "Multiple Block","Multiple Block","Multiple Block","Frenzy","Frenzy","Frenzy","Frenzy","Pile Driver","Pile Driver","Pile Driver",
  "Hit and Run","Hit and Run","Dump-Off","Dump-Off","Pro","Pro","Brawler","Brawler","Grab","Grab","Sidestep","Stand Firm","Fend","Fend",
  "Strip Ball","Strip Ball","Eye Gouge","Juggernaut","Wrestle","Block","Tackle","Dodge","Mighty Blow","Claws","Iron Hard Skin",
  "Thick Skull","Decay","Regeneration","Plague Ridden","Saboteur","Saboteur","Guard","Defensive","Dirty Player","Lone Fouler","Sneaky Git",
  "Quick Foul","Put the Boot In","Safe Pair of Hands","Safe Pair of Hands","Steady Footing","Horns","Dauntless","Foul Appearance","Taunt",
  "Violent Innovator","Take Root","Secret Weapon","Arm Bar","Loner","Jump Up","Trickster","Lethal Flight",
];
const known = new Set<string>(Object.values(SkillType));
const usable = GRANTS.map((n) => [...known].find((k) => k.toLowerCase() === String(n).toLowerCase())).filter(Boolean) as any[];
function lcg(seed: number) { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 2 ** 32; }; }

const DECL: Record<string, number> = { block: 8, blitz: 6, multipleBlock: 12, foul: 8, stab: 8, chainsaw: 8, breatheFire: 8, chomp: 8, vomit: 8, gaze: 6, ballAndChain: 2, special: 2, move: 1, pass: 0.4, handoff: 0.4 };
const STEP: Record<string, number> = { block: 14, "multiple-block": 14, foul: 14, stab: 14, "special-action": 14, "ball-and-chain": 14, move: 2, "stand-up": 2, jump: 0.2 };
const far = (a: any, b: any) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));

const blockCoach: any = {
  name: "block",
  choose({ point, rng, game }: any) {
    const service = game.ctx.gameService;
    const everyone = game.ctx.teams.flatMap((t: any) => t.players);
    const weights = point.candidates.map((c: any) => {
      const cmd = c.commands[0];
      if (c.kind === "end-turn") return 0.02;
      if (c.kind === "end-activation") return 0.08;
      if (cmd.type === "declare-action") return DECL[cmd.action] ?? 0.3;
      if (cmd.type === "move") {
        const end = cmd.path.at(-1); const p = service.getPlayerById(cmd.playerId);
        const beside = everyone.filter((o: any) => o.teamId !== p.teamId && o.gridPosition && far(o.gridPosition, end) === 1).length;
        const ball = game.ctx.gameService.getState().balls[0]?.at;
        const onBall = ball && ball.x === end.x && ball.y === end.y ? 6 : 0;
        const edge = end.y === 0 || end.y === 10 ? 1 : 0;
        return 0.1 + beside * 2 + onBall + edge;
      }
      if (cmd.type === "cancel-action") return 0.02;
      if (cmd.type === "choose-push-direction") {
        const edge = cmd.y < 0 || cmd.x < 0 || everyone.some((o: any) => o.gridPosition && o.gridPosition.x === cmd.x && o.gridPosition.y === cmd.y);
        return edge || cmd.y === 0 ? 5 : 1;
      }
      if (c.kind === "step") return STEP[cmd.type] ?? 0.5;
      return 1;
    });
    const counts = new Map<string, number>();
    point.candidates.forEach((c: any) => { const k = c.commands[0].type; counts.set(k, (counts.get(k) ?? 0) + 1); });
    const w = weights.map((x: number, i: number) => { const t = point.candidates[i].commands[0].type; return t === "declare-action" || t.startsWith("choose") ? x : x / Math.sqrt(counts.get(t) ?? 1); });
    let roll = rng.next() * w.reduce((a: number, b: number) => a + b, 0);
    for (let i = 0; i < w.length; i++) { roll -= w[i]; if (roll <= 0) return Promise.resolve({ index: i }); }
    return Promise.resolve({ index: w.length - 1 });
  },
};

const NUM = /("presentationId":"[a-z-]+)-\d+"/g;
const asSent = ({ name, data }: any) => data === undefined ? { name } : { name, data: JSON.parse(canonical(data).replaceAll(NUM, '$1"')) };
function eventsAsSent(game: any) {
  const sent: any[] = []; let log: any[] = [];
  const watched = (events: any[]) => { events.push = (...added: any[]) => { sent.push(...added.map(asSent)); return Array.prototype.push.apply(events, added); }; return events; };
  Object.defineProperty(game, "eventLog", { get: () => log, set: (e: any[]) => { log = watched(e); } });
  return sent;
}
const stateParts = (game: HeadlessGame) => ({ snapshot: game.snapshot(), pending: game.pendingDecision(), rng: game.ctx.rng.captureState(), stats: game.ctx.matchStats.captureState() });

async function one(type: any, index: number, out: string) {
  const match = planMatches({ seed: 11000, games: index + 1, rosters: Object.values(RosterName) })[index]!;
  const seed = 11000 + index;
  const game: any = createSimGame(seed, match.rosters, 3, "sevens-lineup", type);
  const rnd = lcg(seed * 7919);
  for (const team of game.ctx.teams) {
    team.apothecary = rnd() < 0.7;
    for (const p of team.players) {
      const n = 3 + Math.floor(rnd() * 4);
      for (let i = 0; i < n; i++) { const s = usable[Math.floor(rnd() * usable.length)]; if (!p.skills.some((k: any) => k.type === s)) p.skills.push(getSkill(s)); }
      if (rnd() < 0.3) p.veteran = true;
      if (rnd() < 0.2) p.stats.AV = 6;
    }
  }
  const commands: any[] = []; let save: string | null = null;
  const execute = game.execute.bind(game);
  game.execute = (command: unknown) => {
    const type = (command as any).type;
    if (type === "legal-actions" || type === "state" || type === "offer-inducements") return execute(command);
    if (save === null && game.isAtRest() && game.pendingDecision() === null) save = JSON.stringify(game.matchSave());
    if (save !== null) commands.push(structuredClone(command));
    return execute(command);
  };
  try { await runMatch({ seed, rosters: match.rosters, coaches: [blockCoach, blockCoach], game, maxCommands: 900, ...(type && { gameType: type }) }); } catch (e) { console.error("run", String(e)); }
  const fresh: any = new HeadlessGame({ matchSave: JSON.parse(save!), lazySnapshots: true });
  activateStateFormat(fresh.ctx.gameService.getState());
  const lines = [JSON.stringify({ save: JSON.parse(save!), s: stateChecksum(fresh), state: stateParts(fresh) })];
  const sent = eventsAsSent(fresh);
  for (const command of commands) {
    const response = await fresh.execute(command);
    for (let i = 0; i < 4; i++) await tick();
    const events = sent.splice(0);
    const { legalActions } = await fresh.execute({ type: "legal-actions" });
    lines.push(JSON.stringify({ c: command, ok: response.ok, ...(response.reason !== undefined && { r: response.reason }), s: stateChecksum(fresh), e: fnv1a(canonical(events)), l: fnv1a(canonical(legalActions)), state: stateParts(fresh), events }));
  }
  fs.writeFileSync(path.join(out, `block-${type ?? "sevens"}-${seed}.jsonl.gz`), gzipSync(lines.join("\n") + "\n"));
  process.stdout.write(`${type ?? "sevens"} ${seed} ${commands.length}\n`);
}
console.log = () => undefined; console.warn = () => undefined; 
const [out, from, to] = process.argv.slice(2);
fs.mkdirSync(out!, { recursive: true });
for (let i = Number(from); i < Number(to); i++) for (const type of [undefined, "street-bowl", "gutter-bowl", "beach-bowl"]) await one(type, i, out!);
