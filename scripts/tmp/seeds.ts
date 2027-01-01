import { HeadlessGame } from "../../src/headless/HeadlessGame";
import { WORDS } from "../../src/data/diceWords";
const say = (t: string) => process.stdout.write(t + "\n"); console.log = () => {}; console.warn = () => {};
for (const [name, p] of Object.entries(WORDS)) {
  const found: string[] = []; let sample = ""; const seen = new Map<string, number>();
  for (let seed = 1; seed < 30000 && found.length < 4; seed++) {
    const g = new HeadlessGame({ scenario: p.scenario, seed });
    let events: any[] = []; let why = "";
    const go = async (c: any) => { const r: any = await g.execute(JSON.parse(JSON.stringify(c).replace(/team([12]):(\d+)/g, (_m, t, i) => g.ctx.teams[t - 1]!.players[i].id))); if (!r.ok) why ||= `${c.type}: ${r.reason ?? r.error}`; events.push(...(r.events ?? [])); return r; };
    for (const c of p.commands) { await go(c); for (let i = 0; i < 8; i++) { const d: any = (g as any).pending; if (!d) break; if (d.type === "reroll") await go({ type: "use-reroll", accept: true, source: d.sources.includes("team") ? "team" : d.sources[0] }); else if (d.type === "block-dice") { const k = d.options.findIndex((o: any) => o.type === "pow"); await go(d.choiceStage === "attacker-reroll" ? { type: "keep-block-dice", attackerId: d.attackerId } : { type: "choose-block-result", index: Math.max(0, k) }); } else if (d.type === "push-direction") await go({ type: "choose-push-direction", ...d.options[0] }); else if (d.type === "follow-up") await go({ type: "choose-follow-up", followUp: false }); else if (d.type === "reaction") await go({ type: "use-reaction", accept: false }); else break; } }
    const line = events.filter((e) => e.name === "diceRoll").map((e) => e.data.rollType.replace(/ \(.*\)/, "") + " " + [e.data.value].flat().join(",") + " " + (e.data.resultState ?? "none")).join("|");
    sample ||= line + " :: " + why + " pending " + JSON.stringify((g as any).pending)?.slice(0, 200); const shape = line.replace(/\d/g, "#"); seen.set(shape, (seen.get(shape) ?? 0) + 1);
    if (p.want.test(line)) found.push(`${seed}: ${line}`);
  }
  say(`== ${name}\n  ${g0(found)}\n  sample ${sample}`); if (!found.length) say(JSON.stringify([...seen].sort((a, b) => b[1] - a[1]).slice(0, 6), null, 1));
}
function g0(x: string[]) { return x.join("\n  ") || "NONE"; }
