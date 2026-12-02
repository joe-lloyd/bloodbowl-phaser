import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { type Square } from "../../../src/simulation/ai/board";
import { type Choice, type Drawing } from "./describe";
import { bucketsOf } from "./buckets";
import { type Disagreement, disagreementsOf, type Facet, type Group, groupsOf, pairOf, type Rate, ratesBy } from "./groups";
import { isEntry } from "../policy-lab/lab";
import { type MinedMatch, readMinedFile } from "./schema";
import { type Lesson } from "./teacher";

const CELL = 18;
const SHOWN_GROUPS = 25;

const escape = (text: string) => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
const fixed = (value: number, digits = 2) => value.toFixed(digits);
const percent = (part: number, whole: number) => `${fixed((100 * part) / Math.max(1, whole), 1)}%`;
const centre = (at: number) => at * CELL + CELL / 2;

function arrow(from: Square, to: Square | null, colour: string): string {
  if (!to) return `<circle cx="${String(centre(from.x))}" cy="${String(centre(from.y))}" r="8" fill="none" stroke="${colour}" stroke-width="2"/>`;
  return `<line x1="${String(centre(from.x))}" y1="${String(centre(from.y))}" x2="${String(centre(to.x))}" y2="${String(centre(to.y))}" stroke="${colour}" stroke-width="2.5" marker-end="url(#tip-${colour.slice(1)})"/>`;
}

function marker(colour: string): string {
  return `<marker id="tip-${colour.slice(1)}" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0,0L10,5L0,10z" fill="${colour}"/></marker>`;
}

function pieces(drawing: Drawing): string {
  return drawing.pieces
    .map(({ x, y, ours, down }) => {
      const fill = ours ? "var(--ours)" : "var(--theirs)";
      const style = down ? `fill="none" stroke="${fill}" stroke-width="2"` : `fill="${fill}"`;
      return `<circle cx="${String(centre(x))}" cy="${String(centre(y))}" r="6" ${style}/>`;
    })
    .join("");
}

function boardSvg(drawing: Drawing, planner: Choice, search: Choice): string {
  const width = drawing.cols * CELL;
  const height = drawing.rows * CELL;
  const zoneX = drawing.attacksRight ? width - CELL : 0;
  const ball = drawing.ball
    ? `<circle cx="${String(centre(drawing.ball.x))}" cy="${String(centre(drawing.ball.y))}" r="3.5" fill="var(--ball)"/>`
    : "";
  return `<svg viewBox="0 0 ${String(width)} ${String(height)}" role="img" aria-label="Board">
<defs>${marker("#f87171")}${marker("#4ade80")}</defs>
<rect width="${String(width)}" height="${String(height)}" fill="var(--pitch)"/>
<rect x="${String(zoneX)}" width="${String(CELL)}" height="${String(height)}" fill="var(--zone)"/>
<path d="${Array.from({ length: drawing.cols + 1 }, (_, x) => `M${String(x * CELL)},0V${String(height)}`).join("")}${Array.from({ length: drawing.rows + 1 }, (_, y) => `M0,${String(y * CELL)}H${String(width)}`).join("")}" stroke="var(--grid)" stroke-width="0.5"/>
${pieces(drawing)}${ball}${arrow(planner.from, planner.aim, "#f87171")}${arrow(search.from, search.aim, "#4ade80")}
</svg>`;
}

function describeChoice(choice: Choice): string {
  const intent = choice.intent === choice.kind.replace("-", "") ? "" : ` (${choice.intent})`;
  const rolls = choice.rolls.length > 0 ? choice.rolls.join(", ") : "no rolls";
  return `${choice.kind}${intent}, ${rolls}`;
}

function situationLine({ situation: s }: Lesson, gameType: string): string {
  const carrier = s.carrierToGoal === null ? "" : `, carrier ${String(s.carrierToGoal)} from the end zone`;
  return `${gameType}, half ${String(s.half)}, ${String(s.turnsLeft)} turns left, lead ${String(s.lead)}, ${String(s.rerolls)} re-rolls, ${String(s.acted)} acted, ${String(s.toAct)} to act${carrier}`;
}

function rowClass(option: number, best: number): string {
  if (option === 0) return "planner";
  return option === best ? "search" : "";
}

function optionRows(lesson: Lesson): string {
  return lesson.options
    .map(({ choice, mean, sd }, k) => {
      return `<tr class="${rowClass(k, lesson.best)}"><td>${String(k + 1)}</td><td>${escape(describeChoice(choice))}</td><td>${fixed(choice.price, 1)}</td><td>${fixed(mean, 3)}</td><td>${fixed(sd, 2)}</td></tr>`;
    })
    .join("");
}

function example(member: Disagreement): string {
  const { lesson, planner, search } = member;
  return `<div class="example">${boardSvg(lesson.drawing, planner, search)}
<div><p>${escape(situationLine(lesson, member.gameType))}. Seed ${String(member.seed)}.</p>
<p><span class="red">Planner</span>: ${escape(describeChoice(planner))}. <span class="green">Search</span>: ${escape(describeChoice(search))}. Gap ${fixed(lesson.gap, 3)} ± ${fixed(lesson.se, 3)} TD.</p>
<table><tr><th>#</th><th>Option</th><th>Price</th><th>Mean</th><th>Spread</th></tr>${optionRows(lesson)}</table></div></div>`;
}

const s = (m: Disagreement) => m.lesson.situation;

const meanBy = (members: readonly Disagreement[], read: (m: Disagreement) => number) =>
  members.reduce((sum, m) => sum + read(m), 0) / Math.max(1, members.length);

function groupSection(group: Group, rank: number): string {
  const largest = [...group.members].sort((a, b) => b.lesson.gap - a.lesson.gap)[0];
  const facts = `Turns left ${fixed(meanBy(group.members, (m) => s(m).turnsLeft), 1)}, lead ${fixed(meanBy(group.members, (m) => s(m).lead), 1)}, re-rolls ${fixed(meanBy(group.members, (m) => s(m).rerolls), 1)}, acted ${fixed(meanBy(group.members, (m) => s(m).acted), 1)}`;
  return `<section><h3>${String(rank)}. ${escape(group.label)}</h3>
<p>${String(group.count)} ${group.count === 1 ? "board" : "boards"}, mean gap ${fixed(group.meanGap, 3)} TD, weight ${fixed(group.weight, 2)}. ${facts}.</p>
${largest ? example(largest) : ""}</section>`;
}

function pairTable(disagreements: readonly Disagreement[]): string {
  const rows = groupsOf(disagreements, pairOf)
    .map((g) => `<tr><td>${escape(g.label)}</td><td>${String(g.count)}</td><td>${fixed(g.meanGap, 3)}</td><td>${fixed(g.weight, 2)}</td></tr>`)
    .join("");
  return `<table><tr><th>Planner to search</th><th>Boards</th><th>Mean gap</th><th>Weight</th></tr>${rows}</table>`;
}

function rateTable(title: string, rates: readonly Rate[]): string {
  const rows = rates
    .map((r) => `<tr><td>${escape(r.value)}</td><td>${String(r.boards)}</td><td>${String(r.clear)}</td><td>${percent(r.clear, r.boards)}</td></tr>`)
    .join("");
  return `<table class="rates"><tr><th>${escape(title)}</th><th>Boards</th><th>Clear</th><th>Rate</th></tr>${rows}</table>`;
}

function rateTables(matches: readonly MinedMatch[]): string {
  const lessons = matches.flatMap((m) => m.lessons);
  const buckets = new Map(bucketsOf(lessons.map((l) => l.situation.team)).map((labels, i) => [lessons[i], labels]));
  const facets: [string, Facet][] = [
    ["Game type", (_, gameType) => [gameType]],
    ["Planner's choice", (l) => [l.options[0]?.choice.kind ?? "none"]],
    ["Ball", (l) => [l.situation.ball]],
    ["Turns left", (l) => [String(l.situation.turnsLeft)]],
    ["Players to act", (l) => [l.situation.toAct >= 3 ? "3+" : String(l.situation.toAct)]],
    ["Half", (l) => [String(l.situation.half)]],
    ["Team feature", (l) => buckets.get(l) ?? []],
  ];
  return `<div class="grid">${facets.map(([title, facet]) => rateTable(title, ratesBy(matches, facet))).join("")}</div>`;
}

const STYLE = `:root{color-scheme:dark;--bg:#0f1115;--card:#171a21;--text:#e6e8ee;--muted:#9aa3b2;--line:#2a2f3a;--pitch:#14321f;--zone:#1d4a2e;--grid:#2b5a3a;--ours:#60a5fa;--theirs:#fb923c;--ball:#facc15}
body{margin:0;background:var(--bg);color:var(--text);font:15px/1.5 system-ui,sans-serif}
main{max-width:1100px;margin:0 auto;padding:24px 16px}
section{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:16px;margin:16px 0}
h1,h2,h3{line-height:1.25}h3{margin-top:0}
table{border-collapse:collapse;font-size:13px;margin:8px 0}td,th{border-bottom:1px solid var(--line);padding:4px 8px;text-align:left}
tr.planner td{color:#fca5a5}tr.search td{color:#86efac}.red{color:#f87171}.green{color:#4ade80}
.example{display:grid;grid-template-columns:minmax(0,400px) minmax(0,1fr);gap:16px;align-items:start}.example svg{width:100%;height:auto}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:12px}
@media (max-width:720px){.example{grid-template-columns:1fr}}`;

function renderReport(matches: readonly MinedMatch[]): string {
  const boards = matches.reduce((sum, m) => sum + m.lessons.length, 0);
  const skipped = matches.reduce((sum, m) => sum + m.skipped, 0);
  const disagreements = disagreementsOf(matches);
  const groups = groupsOf(disagreements);
  const head = `<p>${String(matches.length)} planner matches, ${String(boards)} boards searched, ${String(skipped)} skipped with fewer than two options. The search beat the planner by more than twice its noise on ${String(disagreements.length)} boards (${percent(disagreements.length, boards)}), in ${String(groups.length)} patterns.</p>
<p>Arrows: <span class="red">the planner's choice</span>, <span class="green">the search's best</span>. Blue is the side to move, orange the opponent, rings are players down. The shaded column is the end zone the side to move attacks. Gaps are in touchdowns of the position score.</p>`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Coach disagreements</title><style>${STYLE}</style></head>
<body><main><h1>Where the planner and a deep search disagree</h1>${head}
<h2>Action pairs by count times gap</h2>${pairTable(disagreements)}
<h2>Patterns by count times gap</h2>${groups.slice(0, SHOWN_GROUPS).map((g, i) => groupSection(g, i + 1)).join("")}
<h2>Clear disagreements by situation</h2>${rateTables(matches)}</main></body></html>`;
}

if (isEntry(import.meta.url)) {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: { out: { type: "string", default: "sim-results/disagreements/report" } } });
  const matches = positionals.flatMap((file) => readMinedFile(file));
  mkdirSync(values.out, { recursive: true });
  writeFileSync(path.join(values.out, "index.html"), renderReport(matches));
  console.log(`${String(matches.length)} matches reported in ${values.out}/index.html`);
}
