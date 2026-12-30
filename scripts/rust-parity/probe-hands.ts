import fs from "node:fs";
import path from "node:path";
import { gunzipSync, gzipSync } from "node:zlib";
import { GameplayInteractionController } from "../../src/game/controllers/interaction/GameplayInteractionController";
import type {
  InteractionMarker,
  InteractionPitch,
  InteractionScene,
} from "../../src/game/controllers/interaction/ports";
import { kickoffTurnOf } from "../../src/game/kickoff/kickRecord";
import { isTurnRunning } from "../../src/game/kickoff/kickoffTurn";
import { MovementValidator } from "../../src/game/validators/MovementValidator";
import { activeLayout } from "../../src/game/variants/activeMatch";
import { canonical, fnv1a, stateChecksum } from "../../src/headless/checksum";
import { type HeadlessGame, tick } from "../../src/headless/HeadlessGame";
import { enumerateLegalActions } from "../../src/headless/legalActions";
import type { HeadlessCommand, PendingDecision } from "../../src/headless/protocol";
import type { EventBus } from "../../src/services/EventBus";
import { GameEventNames } from "../../src/types/events";
import type { Player } from "../../src/types/Player";
import { getSkill, SkillType } from "../../src/types/Skills";
import { activationRolling } from "../../src/game/rules/awaitingDeclaration";
import { loaded } from "./recorder";

interface Square {
  x: number;
  y: number;
}

type Input =
  | ["press" | "hover" | "take" | "drag", number, number]
  | ["leave" | "escape"]
  | ["send", string, unknown]
  | ["command", HeadlessCommand];

interface Sketch {
  lines: string[];
  lights: boolean;
}

const at = ({ x, y }: Square) => `${String(x)},${String(y)}`;
const all = (squares: readonly Square[]) => squares.map(at).join(" ");
const roll = (r: { type: string; target: number; square: Square; reroll?: unknown }) =>
  `${r.type} ${String(r.target)} ${at(r.square)} ${r.reroll ? "1" : "0"}`;
const step = (s: Square & { over?: Square; reckless?: boolean }) =>
  `${at(s)}${s.over ? `^${at(s.over)}` : ""}${s.reckless ? "!" : ""}`;

function sketchPitch(sketch: Sketch): InteractionPitch {
  const draw = (...words: string[]) => {
    sketch.lines.push(words.join(" | "));
  };
  const marker: InteractionMarker = { destroy: () => undefined, setName: () => marker };
  return {
    worldToGrid: (x, y) => ({ x, y }),
    getPixelPosition: (x, y) => ({ x, y }) as ReturnType<InteractionPitch["getPixelPosition"]>,
    highlightSquare: (square, color, options) => {
      draw(`mark${options?.crowd ? " crowd" : ""} ${at(square)} ${String(color)}`);
      return marker;
    },
    clearHighlights: () => { draw("clear highlights"); },
    clearPath: () => { draw("clear path"); },
    clearHover: () => { draw("clear hover"); },
    clearPassVisualization: () => { draw("clear passes"); },
    clearLayer: (name) => { draw(`clear ${name}`); },
    highlightHoverSquare: (x, y, focus) => { draw(`hover ${at({ x, y })} ${String(focus)}`); },
    drawMovementPath: (route, rolls = [], left = 0) => {
      draw(`path ${route.map(step).join(" ")}`, rolls.map(roll).join(" "), String(left));
    },
    drawJumpTargets: ({ from, landings, hovered }) => {
      const fan = landings.map(({ dest, rolls }) => `${at(dest)}(${rolls.map(roll).join(" ")})`);
      draw(`jump ${at(from)}`, fan.join(" "), hovered ? at(hovered) : "-");
    },
    drawRangeOverlay: (reachable) => { draw(`range ${all(reachable)}`); },
    drawSprintRisks: (risks) => { draw(`sprints ${all(risks)}`); },
    drawTackleZones: (zones) => { draw(`zones ${all(zones)}`); },
    drawPassZones: (ranges) => {
      const zones = [...ranges].flatMap(([kind, squares]) => squares.map((s) => `${at(s)}:${kind}`));
      draw(`reach ${zones.join(" ")}`);
    },
    drawPassLine: (from, to, kind) => { draw(`throw ${at(from)} ${at(to)} ${kind}`); },
    drawInterceptZone: (from, to, { zoneSquares, threatSquares }) => {
      draw(`band ${at(from)} ${at(to)}`, all(zoneSquares), all(threatSquares));
    },
    drawInterceptionRolls: (rolls) => {
      draw(`cuts ${rolls.map((r) => `${at(r.square)} ${String(r.target)}`).join(" ")}`);
    },
    drawHandoffTargets: (targets) => { draw(`gifts ${all(targets)}`); },
    drawAssistRings: (ours, theirs) => { draw(`rings ${all(ours)}`, all(theirs)); },
  };
}

function sceneOf(game: HeadlessGame, sketch: Sketch): InteractionScene {
  const { teams } = game.ctx;
  const light = (word: string, id: string) => {
    if (sketch.lights) sketch.lines.push(`${word} ${id}`);
  };
  return {
    teams,
    team1: teams[0],
    team2: teams[1],
    kickingTeam: teams[1],
    events: { on: () => undefined, off: () => undefined },
    highlightPlayer: (id) => { light("light", id); },
    unhighlightPlayer: (id) => { light("unlight", id); },
    cameras: { main: { worldView: { x: 0, y: 0 }, zoom: 1 } },
    scale: { width: 1, height: 1 },
  };
}

type Told = (data: any) => unknown;
const whole: Told = (data) => data;

const TOLD: readonly [string, Told][] = [
  [GameEventNames.PlayerSelected, ({ player }) => player?.id],
  [GameEventNames.UI_ShowPlayerInfo, ({ id }) => id],
  [GameEventNames.UI_HidePlayerInfo, whole],
  [GameEventNames.UI_TargetRollPreview, (data) => data && { ...data, anchor: undefined }],
  [GameEventNames.UI_RoutePreview, whole],
  [GameEventNames.UI_PassAimed, whole],
  [GameEventNames.UI_ActionPlan, whole],
  [GameEventNames.UI_UpdateActionSteps, whole],
  [GameEventNames.ActionModeChanged, whole],
  [GameEventNames.PlayerMovedInAction, whole],
  [GameEventNames.Camera_ChooseNextPlayer, whole],
  [GameEventNames.UI_RequestConfirmation, whole],
  [GameEventNames.UI_RollBlockDice, whole],
  [GameEventNames.UI_Notification, whole],
  [
    GameEventNames.UI_BlockDialog,
    ({ attackerId, defenderId, analysis }) => ({ attackerId, defenderId, dice: analysis.diceCount, uphill: analysis.isUphill }),
  ],
];

const plain = (value: unknown): unknown =>
  value === undefined
    ? null
    : JSON.parse(
        JSON.stringify(value, (key: string, inner: unknown) => {
          const square = inner as Square | undefined;
          return key === "square" && square ? { x: square.x, y: square.y } : inner;
        })
      );

const CLEARED: Readonly<Record<string, readonly string[]>> = {
  highlights: ["mark", "zones", "range", "sprints"],
  path: ["path", "jump"],
  passes: ["reach", "throw", "band", "cuts", "gifts"],
  highlight: ["mark"],
  range_overlay: ["range"],
  sprint_risk: ["sprints"],
  assist_ring: ["rings"],
  pass_intercept: ["band"],
  intercept_roll_label: ["cuts"],
  hover: ["hover"],
};

const PASSING: ReadonlySet<string> = new Set([
  GameEventNames.PlayerMovedInAction,
  GameEventNames.Camera_ChooseNextPlayer,
]);

const LASTING: ReadonlySet<string> = new Set([
  GameEventNames.PlayerSelected,
  GameEventNames.UI_TargetRollPreview,
  GameEventNames.UI_RoutePreview,
  GameEventNames.UI_PassAimed,
  GameEventNames.UI_ActionPlan,
  GameEventNames.UI_UpdateActionSteps,
]);

class Picture {
  private readonly shown = new Map<string, string>();
  private readonly lit = new Set<string>();

  private draw(line: string): string | null {
    const [word = "", second = ""] = line.split(" ");
    if (word === "clear") for (const gone of CLEARED[second] ?? []) this.shown.delete(gone);
    else if (word === "light") this.lit.add(second);
    else if (word === "unlight") this.lit.delete(second);
    else if (word === "mark") this.shown.set("mark", `${this.shown.get("mark") ?? ""};${line}`);
    else if (word !== "tell") {
      if (word === "path") this.shown.delete("jump");
      this.shown.set(word, line);
    } else if (LASTING.has(second)) this.shown.set(second, line);
    else if (!PASSING.has(second)) return line;
    return null;
  }

  after(lines: readonly string[]): string[] {
    const once = lines.flatMap((line) => this.draw(line) ?? []);
    if (this.shown.get(GameEventNames.PlayerSelected)?.endsWith(" null"))
      this.shown.delete(GameEventNames.UI_UpdateActionSteps);
    const shown = [...this.shown.values()].sort();
    return [...once.sort(), ...shown, `lit ${[...this.lit].sort().join(" ")}`];
  }
}

type Draw = (count: number) => number;

function dice(seed: string): Draw {
  let state = Number.parseInt(fnv1a(seed), 16) || 1;
  return (count) => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) % Math.max(1, count);
  };
}

function some<T>(items: readonly T[], count: number, draw: Draw): T[] {
  const left = [...items];
  const picked: T[] = [];
  while (picked.length < count && left.length > 0) picked.push(...left.splice(draw(left.length), 1));
  return picked;
}

function replyTo(pending: PendingDecision, place: number): HeadlessCommand | null {
  switch (pending.type) {
    case "reroll": return { type: "use-reroll", accept: place % 2 === 0 };
    case "reaction": return { type: "use-reaction", accept: place % 2 === 0 };
    case "bite-target": return null;
    case "interception": return { type: "choose-interception", ...(pending.candidates[0] && { playerId: pending.candidates[0].playerId }) };
    case "apothecary": return { type: "use-apothecary", accept: false };
    case "inducement-choice": return { type: "choose-inducement" };
    case "foul-assists": return { type: "choose-foul-assists", count: pending.available };
    case "reserve-move": return { type: "keep-reserves" };
    case "cross-assist": return { type: "lend-assists", toAttacker: [], toDefender: [] };
    case "block-dice": return { type: "choose-block-result", index: 0 };
    case "push-direction": return { type: "choose-push-direction", ...(pending.options[0] ?? { x: 0, y: 0 }) };
    case "follow-up": return { type: "choose-follow-up", followUp: false };
    case "touchback": return { type: "touchback", playerId: "" };
    case "kickoff-event": return { type: "kickoff-skip" };
  }
}

class Board {
  readonly game: HeadlessGame;
  readonly controller: GameplayInteractionController;
  readonly inputs: Input[] = [];
  readonly logs: string[][] = [];
  readonly asks: boolean[] = [];
  readonly races: boolean[] = [];
  private isRacing = false;
  private readonly sketch: Sketch;
  private readonly draw: Draw;
  private readonly bus: EventBus;
  private seen: Record<string, any> = {};
  private replies = 0;

  constructor(save: unknown, draw: Draw) {
    this.draw = draw;
    this.game = loaded(save);
    this.bus = this.game.ctx.eventBus as EventBus;
    const state = this.game.ctx.gameService.getState();
    this.sketch = { lines: [], lights: kickoffTurnOf(state) === null };
    this.controller = new GameplayInteractionController({
      scene: sceneOf(this.game, this.sketch),
      gameService: this.game.ctx.gameService,
      eventBus: this.bus,
      pitch: sketchPitch(this.sketch),
      movementValidator: new MovementValidator(),
    });
    this.watchForRaces();
    this.bus.on(GameEventNames.TurnStarted, () => { this.controller.deselectPlayer(); });
    for (const name of [GameEventNames.ActionMustBeRedeclared, GameEventNames.RazzleDazzleSecondAction])
      this.bus.on(name as never, () => { this.seen[name] = true; });
    for (const [name, shorten] of TOLD)
      this.bus.on(name as never, (data: unknown) => {
        this.seen[name] = data;
        const told = data === undefined || data === null ? data : shorten(data);
        this.sketch.lines.push(`tell ${name} ${canonical(plain(told))}`);
      });
  }

  private watchForRaces(): void {
    const service = this.game.ctx.gameService;
    const isEarly = (playerId: string) =>
      service.isTurnoverInProgress() || activationRolling(service.getState(), playerId);
    const walk = service.movePlayer.bind(service);
    const rise = service.standUp.bind(service);
    service.movePlayer = (playerId, path) => {
      this.isRacing ||= isEarly(playerId);
      return walk(playerId, path);
    };
    service.standUp = (playerId) => {
      this.isRacing ||= isEarly(playerId);
      return rise(playerId);
    };
  }

  private perform(input: Input): void | Promise<unknown> {
    const { controller } = this;
    switch (input[0]) {
      case "press": controller.handlePointerDown({ worldX: input[1], worldY: input[2] }, false); return;
      case "hover": controller.handlePointerMove({ worldX: input[1], worldY: input[2] }, false); return;
      case "take": controller.startRouteDrag({ worldX: input[1], worldY: input[2] }); return;
      case "drag": controller.dragRouteTo({ worldX: input[1], worldY: input[2] }); return;
      case "leave": controller.leavePitch(); return;
      case "escape": controller.deselectPlayer(); return;
      case "send": this.bus.emit(input[1] as never, (input[2] ?? undefined) as never); return;
      case "command": return this.game.execute(input[1]);
    }
  }

  private async settle(ticks: number): Promise<void> {
    for (let i = 0; i < ticks; i++) await tick();
    if (GameEventNames.ActionMustBeRedeclared in this.seen || GameEventNames.RazzleDazzleSecondAction in this.seen)
      await new Promise((resolve) => setTimeout(resolve, 60));
    for (let i = 0; i < 60 && this.controller.isBusy && !this.game.pendingDecision(); i++)
      await new Promise((resolve) => setTimeout(resolve, 1));
  }

  async put(...input: Input): Promise<void> {
    const lines: string[] = [];
    this.sketch.lines = lines;
    this.seen = {};
    this.isRacing = false;
    const done = this.perform(input);
    const quick = input[0] === "hover" || input[0] === "leave" || input[0] === "drag";
    if (done) await done;
    if (!quick) await this.settle(6);
    if (!quick) lines.push(`state ${stateChecksum(this.game)}`);
    this.asks.push(this.game.pendingDecision() !== null);
    this.races.push(this.isRacing);
    this.inputs.push(input);
    this.logs.push(lines);
    const asked = this.seen[GameEventNames.UI_RequestConfirmation];
    if (asked) {
      const confirmed = this.draw(3) > 0;
      await this.put("send", GameEventNames.UI_ConfirmationResult, { actionId: asked.actionId, confirmed });
    }
    const pending = this.game.pendingDecision();
    const reply = pending && this.replies < 60 ? replyTo(pending, this.replies++) : null;
    if (reply) await this.put("command", reply);
  }

  asked(name: string): any {
    return this.seen[name];
  }

  close(): void {
    this.sketch.lines = [];
    this.controller.destroy();
  }
}

const HANDY: readonly SkillType[] = [
  SkillType.BONE_HEAD, SkillType.ANIMAL_SAVAGERY, SkillType.REALLY_STUPID, SkillType.HYPNOTIC_GAZE, SkillType.THROW_TEAM_MATE,
  SkillType.RIGHT_STUFF, SkillType.RIGHT_STUFF, SkillType.SWOOP, SkillType.KICK_TEAM_MATE, SkillType.BOMBARDIER,
  SkillType.HAIL_MARY_PASS, SkillType.LEAP, SkillType.POGO, SkillType.STAB, SkillType.CHAINSAW, SkillType.BREATHE_FIRE,
  SkillType.PROJECTILE_VOMIT, SkillType.MONSTROUS_MOUTH, SkillType.MULTIPLE_BLOCK, SkillType.PUNT,
  SkillType.FUMBLEROOSKI, SkillType.JUMP_UP, SkillType.SPRINT, SkillType.DODGE, SkillType.TACKLE, SkillType.TITCHY,
  SkillType.STUNTY, SkillType.PREHENSILE_TAIL, SkillType.CLOUD_BURSTER, SkillType.VERY_LONG_LEGS,
  SkillType.EXTRA_ARMS, SkillType.PRO, SkillType.LEADER, SkillType.TIMMM_BER, SkillType.DISTURBING_PRESENCE,
  SkillType.SURE_FEET, SkillType.SURE_HANDS, SkillType.PASS, SkillType.CATCH, SkillType.ACCURATE, SkillType.CANNONEER,
  SkillType.STRONG_ARM, SkillType.NERVES_OF_STEEL, SkillType.DIRTY_PLAYER, SkillType.LONE_FOULER,
  SkillType.IRON_HARD_SKIN, SkillType.STAND_FIRM, SkillType.WRESTLE, SkillType.BLOCK, SkillType.BIG_HAND,
  SkillType.BALL_AND_CHAIN, SkillType.DIVING_CATCH, SkillType.GUARD, SkillType.DRUNKARD, SkillType.NO_BALL,
  SkillType.TWO_HEADS, SkillType.SQUIG_RAGE, SkillType.BLOODLUST, SkillType.TAKE_ROOT, SkillType.UNCHANNELLED_FURY,
];

function teachAll(game: HeadlessGame, draw: Draw): void {
  for (const player of game.ctx.teams.flatMap((team) => team.players)) {
    for (const type of some(HANDY, 1 + draw(3), draw))
      if (player.skills.every((known) => known.type !== type)) player.skills.push(getSkill(type));
    if (draw(5) === 0) player.stats = { ...player.stats, MA: 1 + draw(4) };
    if (draw(12) === 0) player.veteran = true;
  }
}

const squaresOf = (players: readonly Player[]) =>
  players.flatMap((player) => (player.gridPosition ? [{ ...player.gridPosition }] : []));

class Hands {
  private readonly board: Board;
  private readonly draw: Draw;

  constructor(board: Board, draw: Draw) {
    this.board = board;
    this.draw = draw;
  }

  private get service() {
    return this.board.game.ctx.gameService;
  }

  private anywhere(): Square {
    const { cols, rows } = activeLayout();
    return { x: this.draw(cols + 1) - (this.draw(9) === 0 ? 1 : 0), y: this.draw(rows + 1) - (this.draw(9) === 0 ? 1 : 0) };
  }

  private near(player: Player): Square[] {
    const reach = this.service.getAvailableMovements(player.id).map(({ x, y }) => ({ x, y }));
    return some(reach, 3, this.draw);
  }

  private people(player: Player): Square[] {
    const spot = player.gridPosition ?? { x: 0, y: 0 };
    const gap = (square: Square) => Math.max(Math.abs(square.x - spot.x), Math.abs(square.y - spot.y));
    const close = squaresOf([...this.service.getOpponents(player.teamId), ...this.service.getTeammates(player.id)]);
    const sorted = close.sort((a, b) => gap(a) - gap(b));
    return [...sorted.slice(0, 2), ...some(sorted.slice(2), 2, this.draw)];
  }

  private async look(player: Player): Promise<void> {
    const ball = this.service.getState().balls[0].at;
    const squares = [...this.near(player), ...this.people(player), this.anywhere(), ...(ball ? [{ ...ball }] : [])];
    for (const { x, y } of some(squares, 5, this.draw)) await this.board.put("hover", x, y);
  }

  private async press(square: Square | undefined): Promise<void> {
    if (!square) return;
    await this.board.put("press", square.x, square.y);
  }

  private async pickEveryFinish(): Promise<void> {
    const plan = this.board.asked(GameEventNames.UI_ActionPlan);
    const options: { pick: string }[] = plan?.choice?.options ?? [];
    for (const { pick } of options.slice(1))
      await this.board.put("send", GameEventNames.UI_PickFinish, { pick });
  }

  private async tryStep(player: Player): Promise<void> {
    const steps: { id: string; half?: string }[] = this.board.controller.actionSteps;
    const ids = [...steps.map(({ id }) => id), ...(this.draw(2) === 0 ? ["jump"] : []), "fumblerooski"];
    const stepId = ids[this.draw(ids.length)];
    await this.board.put("send", GameEventNames.UI_StepSelected, { stepId });
    await this.look(player);
  }

  private async aim(player: Player): Promise<void> {
    if (this.draw(2) === 0) await this.press(this.near(player)[0]);
    if (this.draw(2) === 0) await this.press(this.near(player)[0]);
    await this.look(player);
    if (this.draw(2) === 0) await this.tryStep(player);
    const people = this.people(player);
    await this.press(this.draw(4) === 0 ? this.anywhere() : people[this.draw(people.length)]);
    await this.pickEveryFinish();
    await this.look(player);
  }

  async drag(player: Player): Promise<void> {
    const start = player.gridPosition;
    if (!start) return;
    await this.board.put("take", start.x, start.y);
    let here = { ...start };
    for (let i = 0; i < 5; i++) {
      here = { x: here.x + this.draw(3) - 1, y: here.y + this.draw(3) - 1 };
      await this.board.put("drag", here.x, here.y);
    }
  }

  async act(player: Player, action: string, more: object): Promise<void> {
    await this.board.put("send", GameEventNames.UI_ActionSelected, { playerId: player.id, action, ...more });
    await this.look(player);
    await this.tryStep(player);
    await this.aim(player);
    const last = this.draw(4);
    if (last === 0) {
      await this.board.put("send", GameEventNames.UI_GoMovePlan, null);
      return;
    }
    if (last < 3) await this.board.put("send", GameEventNames.UI_ClearMovePlan, null);
    await this.aim(player);
    await this.board.put("send", GameEventNames.UI_ClearMovePlan, null);
    await this.board.put("send", GameEventNames.UI_CancelAction, null);
    await this.board.put("leave");
  }

  async play(player: Player): Promise<void> {
    await this.press(player.gridPosition);
    await this.look(player);
    if (this.draw(3) === 0) await this.drag(player);
    const legal = enumerateLegalActions({ ctx: this.board.game.ctx, pending: this.board.game.pendingDecision() });
    const entry = legal.players.find(({ playerId }) => playerId === player.id);
    const choices = (entry?.actions ?? []).map((action) => ({ action: String(action), more: {} as object }));
    for (const replacement of entry?.replacementActions ?? [])
      if (replacement.blitz) choices.push({ action: "blitz", more: { blockReplacement: replacement.blockReplacement } });
    if (choices.some(({ action }) => action === "throwTeamMate"))
      choices.push({ action: "throwTeamMate", more: { teamMateMode: "kick" } });
    choices.push({ action: "move", more: { half: this.draw(2) === 0 ? "jump" : "standup" } });
    for (const { action, more } of some(choices, 3, this.draw)) {
      if (this.service.hasPlayerActed(player.id)) break;
      if (this.board.controller.selectedPlayerId !== player.id) await this.press(player.gridPosition);
      await this.act(player, action, more);
    }
    await this.board.put(this.draw(2) === 0 ? "escape" : "leave");
    if (this.draw(4) === 0) await this.board.put("send", GameEventNames.UI_EndActivation, null);
  }

  async playAll(): Promise<void> {
    const state = this.service.getState();
    const own = this.service.getTeam(state.activeTeamId ?? "")?.players ?? [];
    const others = this.service.getOpponents(state.activeTeamId ?? "");
    const ready = own.filter((player) => player.gridPosition && this.service.canActivate(player.id));
    const rest = [...own, ...others].filter((player) => player.gridPosition && !ready.includes(player));
    for (const player of [...some(rest, 1, this.draw), ...some(ready, 3, this.draw)]) {
      const now = this.service.getState();
      if (!isTurnRunning(now) || now.activeTeamId !== state.activeTeamId || this.board.game.pendingDecision()) return;
      await this.play(player);
    }
  }
}

interface Asked {
  out: string;
  every: number;
  full: boolean;
}

function boardOf(game: HeadlessGame, seed: string, wild: boolean): unknown {
  const save = plain(game.matchSave());
  if (!wild) return save;
  const taught = loaded(save);
  teachAll(taught, dice(`${seed} skills`));
  return plain(taught.matchSave());
}

async function probe(save: unknown, seed: string) {
  const draw = dice(seed);
  const board = new Board(save, draw);
  try {
    await new Hands(board, draw).playAll();
  } finally {
    board.close();
  }
  return board;
}

async function probeMatch(file: string, { out, every, full }: Asked): Promise<[number, number]> {
  const [first, ...rest] = gunzipSync(fs.readFileSync(file)).toString("utf8").trimEnd().split("\n");
  const game = loaded(JSON.parse(first ?? "").save);
  const lines: string[] = [];
  let seen = 0;
  let inputs = 0;
  for (const [place, text] of rest.entries()) {
    const line: { c: HeadlessCommand; do?: string } = JSON.parse(text);
    if (line.do) break;
    const state = game.ctx.gameService.getState();
    const open = isTurnRunning(state) && !game.pendingDecision() && game.isAtRest();
    if (open && seen++ % every === every - 1) {
      const seed = `${path.basename(file)}-${String(place)}`;
      const save = boardOf(game, seed, lines.length % 2 === 1);
      const board = await probe(save, seed);
      inputs += board.inputs.length;
      const picture = new Picture();
      const pictures = board.logs.map((log) => picture.after(log));
      const sums = (texts: string[][]) => texts.map((lines) => fnv1a(lines.join("\n")));
      lines.push(JSON.stringify({
        at: place,
        save,
        inputs: board.inputs,
        asks: board.asks,
        races: board.races,
        states: board.logs.map((log) => log.findLast((line) => line.startsWith("state")) ?? ""),
        sums: sums(board.logs),
        settled: sums(pictures),
        ...(full && { logs: board.logs, pictures }),
      }));
    }
    await game.execute(line.c);
    for (let i = 0; i < 4; i++) await tick();
  }
  fs.writeFileSync(path.join(out, path.basename(file)), gzipSync(`${lines.join("\n")}\n`));
  return [lines.length, inputs];
}

const full = process.argv.includes("--full");
const [out, every, ...files] = process.argv.slice(2).filter((word) => word !== "--full");
if (!out || files.length === 0) {
  console.error("Usage: tsx scripts/rust-parity/probe-hands.ts <out folder> <every nth command> [--full] <recording.jsonl.gz>...");
  process.exitCode = 2;
} else {
  fs.mkdirSync(out, { recursive: true });
  for (const name of ["log", "warn", "error"] as const) console[name] = () => undefined;
  process.on("unhandledRejection", () => undefined);
  for (const file of files) {
    const [boards, inputs] = await probeMatch(file, { out, every: Number(every), full });
    process.stdout.write(`${path.basename(file)}: ${String(boards)} boards, ${String(inputs)} inputs\n`);
  }
}
