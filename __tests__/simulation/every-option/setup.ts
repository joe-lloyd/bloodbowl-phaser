import { HeadlessGame } from "../../../src/headless/HeadlessGame";
import type {
  HeadlessCommand,
  PendingDecision,
} from "../../../src/headless/protocol";
import { GamePhase, SubPhase } from "../../../src/types/GameState";
import type {
  PlayerPlacement,
  ScenarioSetup,
} from "../../../src/types/Scenario";
import type { BlockResultType } from "../../../src/services/BlockResolutionService";
import type { SkillType } from "../../../src/types/Skills";
import { fixtureValue } from "../../../src/testing/fixtureValue";
import type { MatchFormat } from "../../../src/game/variants/activeMatch";

export type Level = "planner" | "Hard";

type Setup = Pick<ScenarioSetup, "team1Placements"> & Partial<ScenarioSetup>;

export function board(
  setup: Setup,
  seed = 1,
  format?: MatchFormat
): HeadlessGame {
  const subject = new HeadlessGame({
    seed,
    ...(format && { format }),
    scenario: {
      id: "every-option",
      name: "Every option",
      description: "",
      setup: {
        phase: GamePhase.PLAY,
        subPhase: SubPhase.TURN_RECEIVING,
        activeTeam: "team1",
        turn: 3,
        teamRerolls: { team1: 0, team2: 0 },
        team2Placements: [{ playerIndex: 0, x: 1, y: 1 }],
        ...setup,
      },
    },
  });
  subject.keepForks();
  return subject;
}

export function lastTurnOfMatch(subject: HeadlessGame): HeadlessGame {
  subject.ctx.gameService.seedTurnCounts(6);
  subject.ctx.gameService.getState().turn.isHalf2 = true;
  return subject;
}

export function league(subject: HeadlessGame): HeadlessGame {
  subject.ctx.gameService.getState().competition = true;
  for (const team of subject.ctx.teams) team.advancementMode = "advanced-league";
  return subject;
}

export const STAR_VALUE = 200_000;

export function priced(subject: HeadlessGame, team: 0 | 1, costs: readonly number[]) {
  for (const [index, cost] of costs.entries())
    fixtureValue(subject.ctx.teams[team].players[index]).cost = cost;
  return subject;
}

export const at = (
  playerIndex: number,
  [x, y]: readonly [number, number],
  extra: Partial<PlayerPlacement> = {}
): PlayerPlacement => ({ playerIndex, x, y, ...extra });

export const ourId = (subject: HeadlessGame, index: number) =>
  fixtureValue(subject.ctx.teams[0].players[index]).id;

export const theirId = (subject: HeadlessGame, index: number) =>
  fixtureValue(subject.ctx.teams[1].players[index]).id;

export type Wants = Readonly<Record<string, unknown>>;

export interface OptionCase {
  name: string;
  board: () => HeadlessGame | Promise<HeadlessGame>;
  wants: (subject: HeadlessGame) => Wants;
  gap?: Partial<Record<Level, string>>;
  plannerOnly?: string;
  refuses?: true;
}

export interface CaseGroup {
  title: string;
  cases: readonly OptionCase[];
}

export interface Plan {
  setup: Setup;
  script: (subject: HeadlessGame) => HeadlessCommand[];
  face?: BlockResultType;
  followUp?: boolean;
}

function blockDice(
  pending: Extract<PendingDecision, { type: "block-dice" }>,
  face: BlockResultType | undefined
): HeadlessCommand | null {
  if (pending.choiceStage === "attacker-reroll")
    return { type: "keep-block-dice", attackerId: pending.attackerId };
  const index = pending.options.findIndex((o) => o.type === face);
  return index === -1 ? null : { type: "choose-block-result", index };
}

function scripted(
  pending: PendingDecision,
  plan: Plan
): HeadlessCommand | null {
  if (pending.type === "block-dice") return blockDice(pending, plan.face);
  if (pending.type === "follow-up")
    return { type: "choose-follow-up", followUp: plan.followUp ?? false };
  if (pending.type === "reroll") return { type: "use-reroll", accept: false };
  if (pending.type !== "push-direction") return null;
  const [square] = pending.options;
  return square ? { type: "choose-push-direction", ...square } : null;
}

type Wanted = (pending: PendingDecision) => boolean;

async function offered(subject: HeadlessGame, plan: Plan, wanted: Wanted) {
  let pending: PendingDecision | null = null;
  for (const command of plan.script(subject)) {
    const response = await subject.execute(command);
    if (!response.ok) return false;
    pending = response.pendingDecision;
  }
  for (let step = 0; step < 12 && pending; step++) {
    if (wanted(pending)) return true;
    const command = scripted(pending, plan);
    if (!command) return false;
    const response = await subject.execute(command);
    if (!response.ok) return false;
    pending = response.pendingDecision;
  }
  return false;
}

const SEEDS = 400;

export async function reach(plan: Plan, wanted: Wanted): Promise<HeadlessGame> {
  for (let seed = 1; seed <= SEEDS; seed++) {
    const subject = board(plan.setup, seed);
    if (await offered(subject, plan, wanted)) return subject;
  }
  throw new Error("No seed reached the offer");
}

export const declared = (
  playerId: string,
  action: string,
  more: Wants = {}
): Wants => ({ type: "declare-action", playerId, action, ...more });

export const reaction =
  (skill: SkillType) =>
  (pending: PendingDecision): boolean =>
    pending.type === "reaction" && pending.skill === skill;

const accepts = { type: "use-reaction", accept: true };

export const declines = { type: "use-reaction", accept: false };

const theirMove =
  (to: { x: number; y: number }) =>
  (subject: HeadlessGame): HeadlessCommand[] => [
    { type: "declare-action", playerId: theirId(subject, 0), action: "move" },
    { type: "move", playerId: theirId(subject, 0), path: [to] },
  ];

export const blockBy =
  (team: 0 | 1) =>
  (subject: HeadlessGame): HeadlessCommand[] => {
    const [attacker, defender] =
      team === 0
        ? [ourId(subject, 0), theirId(subject, 0)]
        : [theirId(subject, 0), ourId(subject, 0)];
    return [
      { type: "declare-action", playerId: attacker, action: "block" },
      { type: "block", attackerId: attacker, defenderId: defender },
    ];
  };

export const reacts = (
  name: string,
  plan: Plan,
  skill: SkillType
): OptionCase => ({
  name,
  board: () => reach(plan, reaction(skill)),
  wants: () => accepts,
});

export const ourBlock = (
  skills: NonNullable<PlayerPlacement["skills"]>
): Plan => ({
  setup: {
    team1Placements: [at(0, [10, 5], { skills }), at(1, [2, 1])],
    team2Placements: [at(0, [11, 5], { hasBall: true }), at(1, [17, 9])],
  },
  script: blockBy(0),
});

export const dodgesAway = (ours: Partial<PlayerPlacement>): Plan => ({
  setup: {
    activeTeam: "team2",
    team1Placements: [at(0, [11, 5], ours), at(1, [2, 1])],
    team2Placements: [at(0, [10, 5], { hasBall: true }), at(1, [15, 9])],
  },
  script: theirMove({ x: 9, y: 5 }),
});

export const carrierDodges = (
  teamRerolls: NonNullable<ScenarioSetup["teamRerolls"]>,
  mates: PlayerPlacement[]
): Plan => ({
  setup: {
    teamRerolls,
    team1Placements: [
      at(0, [14, 5], { hasBall: true, stats: { MA: 6, AG: 4 } }),
      ...mates,
    ],
    team2Placements: [at(0, [13, 5])],
  },
  script: (subject) => [
    { type: "declare-action", playerId: ourId(subject, 0), action: "move" },
    { type: "move", playerId: ourId(subject, 0), path: [{ x: 15, y: 5 }] },
  ],
});
