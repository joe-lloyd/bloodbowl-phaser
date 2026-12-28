import { describe, expect, it } from "vitest";
import {
  blockPreviewLines,
  bombInterceptPreviewLine,
  catchTarget,
  dodgeTarget,
  foulPreview,
  interceptPreviewLine,
  jumpTarget,
  passTarget,
  pickupTarget,
  secureBallTarget,
  teamMateThrowTarget,
} from "../../../src/game/rules/rollPreview";
import type { Weather } from "../../../src/game/rules/weather";
import { BlockValidator } from "../../../src/game/validators/BlockValidator";
import { type Player, PlayerStatus } from "../../../src/types/Player";
import { SkillType, getSkill } from "../../../src/types/Skills";
import { createTestPlayer } from "../../fixtures/players";
import { GameStateBuilder } from "../../utils/test-builders";

const HERE = { x: 5, y: 5 };

function made(id: string, gridPosition: { x: number; y: number }, ...skills: SkillType[]): Player {
  return createTestPlayer({
    id,
    number: 1,
    teamId: "ours",
    status: PlayerStatus.ACTIVE,
    stats: { MA: 6, ST: 3, AG: 3, PA: 4, AV: 9 },
    gridPosition,
    skills: skills.map((skill) => getSkill(skill)),
  });
}

const us = (...skills: SkillType[]) => made("us", HERE, ...skills);
const them = (x: number, y: number, ...skills: SkillType[]) => ({
  ...made(`them-${String(x)}-${String(y)}`, { x, y }, ...skills),
  teamId: "theirs",
});
const weather = (now: Weather) => ({ ...new GameStateBuilder().build(), weather: now });

const range = (type: "Quick Pass" | "Short Pass" | "Long Pass" | "Long Bomb", modifier: number) =>
  ({ type, modifier, minDistance: 0, maxDistance: 13 });
const numbered = (player: Player, number: number) => ({ ...player, number });

interface Block {
  at: Player;
  def: Player;
  helpers: Player[];
  viewer?: string;
}

function blockLines({ at: attacker, def: defender, helpers, viewer = "ours" }: Block): string[] {
  const analysis = new BlockValidator().analyzeBlock({
    attacker,
    defender,
    allPlayers: [attacker, defender, ...helpers],
    activeTeamId: "ours",
  });
  return blockPreviewLines(analysis, attacker, defender, viewer);
}

describe("the number a coach sees before the dice, for an Agility 3+ player", () => {
  it.each([
    { on: "an open square", player: us(), foes: [them(6, 5)], target: 3 },
    { on: "an open square, away from a Prehensile Tail", player: us(), foes: [them(6, 5, SkillType.PREHENSILE_TAIL)], target: 4 },
    { on: "a marked square", player: us(), foes: [them(3, 5)], target: 4 },
    { on: "a square a Tail marks", player: us(), foes: [them(3, 5, SkillType.PREHENSILE_TAIL)], target: 4 },
    { on: "a square a Titchy player marks", player: us(), foes: [them(3, 5, SkillType.TITCHY)], target: 3 },
    { on: "a marked square with Stunty", player: us(SkillType.STUNTY), foes: [them(3, 5)], target: 3 },
  ])("Dodge to $on: $target+", ({ player, foes, target }) => {
    expect(dodgeTarget(player, { from: HERE, to: { x: 4, y: 5 } }, foes)).toBe(target);
  });

  it.each([
    { how: "unmarked", player: us(), foes: [], bonus: 0, target: 3 },
    { how: "unmarked with a bonus", player: us(), foes: [], bonus: 1, target: 2 },
    { how: "leaving one marker", player: us(), foes: [them(4, 4)], bonus: 0, target: 4 },
    { how: "leaving two, landing next to one", player: us(), foes: [them(4, 4), them(4, 5), them(8, 5)], bonus: 0, target: 5 },
    { how: "leaving one, landing next to two", player: us(), foes: [them(4, 4), them(8, 5), them(8, 6)], bonus: 0, target: 5 },
    { how: "leaving a Prehensile Tail", player: us(), foes: [them(4, 4, SkillType.PREHENSILE_TAIL)], bonus: 0, target: 5 },
    { how: "leaving one with Leap", player: us(SkillType.LEAP), foes: [them(4, 4)], bonus: 0, target: 4 },
    { how: "leaving two with Leap", player: us(SkillType.LEAP), foes: [them(4, 4), them(4, 5)], bonus: 0, target: 4 },
    { how: "leaving two with Pogo", player: us(SkillType.POGO), foes: [them(4, 4), them(4, 5)], bonus: 0, target: 3 },
    { how: "leaving two with Very Long Legs", player: us(SkillType.VERY_LONG_LEGS), foes: [them(4, 4), them(4, 5)], bonus: 0, target: 4 },
  ])("Jump $how: $target+", ({ player, foes, bonus, target }) => {
    expect(jumpTarget({ player, from: HERE, to: { x: 7, y: 5 }, opponents: foes }, bonus)).toBe(target);
  });

  it.each([
    { how: "of a pass", player: us(), foes: [], origin: "pass", target: 3 },
    { how: "beside an opponent", player: us(), foes: [them(6, 5)], origin: "pass", target: 4 },
    { how: "with a Disturbing Presence three squares away", player: us(), foes: [them(8, 5, SkillType.DISTURBING_PRESENCE)], origin: "pass", target: 4 },
    { how: "with a Disturbing Presence three squares down", player: us(), foes: [them(5, 8, SkillType.DISTURBING_PRESENCE)], origin: "pass", target: 4 },
    { how: "with a Disturbing Presence four squares away", player: us(), foes: [them(9, 5, SkillType.DISTURBING_PRESENCE)], origin: "pass", target: 3 },
    { how: "with an ordinary opponent three squares away", player: us(), foes: [them(8, 5)], origin: "pass", target: 3 },
    { how: "of a pass with Diving Catch", player: us(SkillType.DIVING_CATCH), foes: [], origin: "pass", target: 2 },
    { how: "of a hand-off with Diving Catch", player: us(SkillType.DIVING_CATCH), foes: [], origin: "handoff", target: 3 },
  ] as const)("Catch $how: $target+", ({ player, foes, origin, target }) => {
    expect(catchTarget(player, [...foes], weather("Nice"), origin)).toBe(target);
  });

  it.each([
    { how: "marked in the rain", player: us(), pick: 5, secure: 4 },
    { how: "marked in the rain with Big Hand", player: us(SkillType.BIG_HAND), pick: 3, secure: 2 },
    { how: "marked in the rain with Extra Arms", player: us(SkillType.EXTRA_ARMS), pick: 4, secure: 4 },
  ])("Pick up $pick+ and Secure the Ball $secure+ when $how", ({ player, pick, secure }) => {
    const rain = weather("Pouring Rain");
    const foes = [them(6, 5)];
    expect([pickupTarget(player, HERE, foes, rain), secureBallTarget(player, HERE, foes, rain)]).toEqual([pick, secure]);
  });
});

describe("the number a coach sees before a throw, for a Passing 4+ player", () => {
  const quick = range("Quick Pass", 0);
  const short = range("Short Pass", -1);
  const long = range("Long Pass", -2);

  it.each([
    { how: "a Short Pass", player: us(), foes: [], over: short, target: 5 },
    { how: "a Quick Pass with Accurate", player: us(SkillType.ACCURATE), foes: [], over: quick, target: 3 },
    { how: "a Short Pass with Accurate", player: us(SkillType.ACCURATE), foes: [], over: short, target: 4 },
    { how: "a Short Pass with Cannoneer", player: us(SkillType.CANNONEER), foes: [], over: short, target: 5 },
    { how: "a Long Pass with Accurate", player: us(SkillType.ACCURATE), foes: [], over: long, target: 6 },
    { how: "a Long Pass with Cannoneer", player: us(SkillType.CANNONEER), foes: [], over: long, target: 5 },
    { how: "a marked Quick Pass", player: us(), foes: [them(6, 5)], over: quick, target: 5 },
    { how: "a Quick Pass near a Disturbing Presence", player: us(), foes: [them(7, 5, SkillType.DISTURBING_PRESENCE)], over: quick, target: 5 },
  ])("$how: $target+", ({ player, foes, over, target }) => {
    expect(passTarget(player, foes, 0, over)).toBe(target);
  });

  it.each([
    { how: "a team-mate", thrower: us(), foes: [], now: "Nice", target: 5 },
    { how: "a team-mate with Strong Arm", thrower: us(SkillType.STRONG_ARM), foes: [], now: "Nice", target: 4 },
    { how: "a team-mate while marked, with Strong Arm", thrower: us(SkillType.STRONG_ARM), foes: [them(6, 5)], now: "Nice", target: 5 },
    { how: "a team-mate into the sun", thrower: us(), foes: [], now: "Very Sunny", target: 6 },
  ] as const)("throws $how: $target+", ({ thrower, foes, now, target }) => {
    expect(teamMateThrowTarget({ thrower, opponents: [...foes], range: short, state: weather(now) })).toBe(target);
  });

  it("names both numbers of an interception, or one when they are the same", () => {
    const quickHands = { ...them(6, 5), number: 4, stats: { ...them(6, 5).stats, AG: 2 } };
    const open = { ...quickHands, gridPosition: { x: 9, y: 9 } };
    expect([
      bombInterceptPreviewLine(open, [us()]).line,
      bombInterceptPreviewLine(quickHands, [us()]).line,
      interceptPreviewLine({ ...them(6, 5), number: 7 }, [us()], weather("Nice")).line,
    ]).toEqual([
      "Intercept #4: 5+, if inaccurate 4+",
      "Intercept #4: 6+, if inaccurate 5+",
      "Intercept #7: 6+",
    ]);
  });
});

describe("what a coach reads before a Block", () => {
  const helper = numbered(made("helper", { x: 7, y: 5 }), 8);
  const second = numbered(made("second", { x: 7, y: 6 }), 9);

  it.each([
    { who: "even players", at: us(), def: them(6, 5), helpers: [], read: ["1 die, you pick", "ST 3 vs 3"] },
    {
      who: "two assists",
      at: us(),
      def: them(6, 5),
      helpers: [helper, second],
      read: ["2 dice, you pick", "ST 5 (3 +2) vs 3", "Our assists: #8, #9"],
    },
    {
      who: "a stronger defender with help",
      at: us(),
      def: { ...them(6, 5), stats: { ...them(6, 5).stats, ST: 4 } },
      helpers: [numbered(them(4, 5), 3)],
      read: ["2 dice, they pick", "ST 3 vs 5 (4 +1)", "Their assists: #3"],
    },
    { who: "Dodge", at: us(), def: them(6, 5, SkillType.DODGE), helpers: [], read: ["1 die, you pick", "ST 3 vs 3", "Their Dodge: Stumble becomes Push"] },
    { who: "Tackle against Dodge", at: us(SkillType.TACKLE), def: them(6, 5, SkillType.DODGE), helpers: [], read: ["1 die, you pick", "ST 3 vs 3", "Our Tackle cancels Dodge"] },
    {
      who: "Block on both sides",
      at: us(SkillType.BLOCK),
      def: them(6, 5, SkillType.BLOCK),
      helpers: [],
      read: ["1 die, you pick", "ST 3 vs 3", "Their Block: safe on Both Down", "Our Block: safe on Both Down"],
    },
    {
      who: "Wrestle and Stand Firm",
      at: us(SkillType.WRESTLE),
      def: them(6, 5, SkillType.STAND_FIRM),
      helpers: [],
      read: ["1 die, you pick", "ST 3 vs 3", "Wrestle: both may go Prone on Both Down", "Their Stand Firm: may refuse a Push"],
    },
    { who: "a defender with Wrestle", at: us(), def: them(6, 5, SkillType.WRESTLE), helpers: [], read: ["1 die, you pick", "ST 3 vs 3", "Wrestle: both may go Prone on Both Down"] },
  ])("$who", ({ at, def, helpers, read }) => {
    expect(blockLines({ at, def, helpers })).toEqual(read);
  });

  it("turns ours into theirs for the other coach", () => {
    const block = { at: us(SkillType.BLOCK), def: them(6, 5, SkillType.DODGE), helpers: [helper, second] };
    expect(blockLines({ ...block, viewer: "theirs" })).toEqual([
      "2 dice, they pick",
      "ST 5 (3 +2) vs 3",
      "Their assists: #8, #9",
      "Our Dodge: Stumble becomes Push",
      "Their Block: safe on Both Down",
    ]);
  });

  it("says when a Barricade helps the defender", () => {
    const attacker = us();
    const defender = them(6, 5);
    const analysis = new BlockValidator().analyzeBlock({ attacker, defender, allPlayers: [attacker, defender], activeTeamId: "ours" });
    expect(blockPreviewLines({ ...analysis, barricadeCover: true, defenderST: 4 }, attacker, defender, "ours")).toEqual([
      "1 die, you pick",
      "ST 3 vs 4 (3 +1)",
      "Their Barricade: +1 ST",
    ]);
  });
});

describe("what a coach reads before a Foul on Armour 9+", () => {
  const down = (...skills: SkillType[]) => ({ ...them(6, 5, ...skills), status: PlayerStatus.PRONE });
  const helper = { ...made("helper", { x: 7, y: 5 }), number: 8 };
  const DOUBLE = "A double sends the fouler off.";

  it.each([
    { who: "alone", fouler: us(), target: down(), helpers: [], read: ["Armour: 9+", DOUBLE] },
    { who: "with an assist", fouler: us(), target: down(), helpers: [helper], read: ["Armour: 8+", "Our assists: #8", DOUBLE] },
    { who: "with Dirty Player", fouler: us(SkillType.DIRTY_PLAYER), target: down(), helpers: [], read: ["Armour: 8+", "Includes Dirty Player on armour", DOUBLE] },
    {
      who: "with Dirty Player on Iron Hard Skin",
      fouler: us(SkillType.DIRTY_PLAYER),
      target: down(SkillType.IRON_HARD_SKIN),
      helpers: [],
      read: ["Armour: 9+", "Iron Hard Skin cancels armour modifiers", DOUBLE],
    },
    { who: "as a Lone Fouler", fouler: us(SkillType.LONE_FOULER), target: down(), helpers: [], read: ["Armour: 9+", "Lone Fouler may re-roll the armour roll", DOUBLE] },
    {
      who: "as a Lone Fouler with an assist",
      fouler: us(SkillType.LONE_FOULER),
      target: down(),
      helpers: [helper],
      read: ["Armour: 8+", "Our assists: #8", DOUBLE],
    },
    {
      who: "as a Lone Fouler against an assist",
      fouler: us(SkillType.LONE_FOULER),
      target: down(),
      helpers: [{ ...them(4, 5), number: 3 }],
      read: ["Armour: 10+", "Their assists: #3", DOUBLE],
    },
  ])("$who", ({ fouler, target, helpers, read }) => {
    expect(foulPreview(fouler, target, [fouler, target, ...helpers], new GameStateBuilder().build()).lines).toEqual(read);
  });
});
