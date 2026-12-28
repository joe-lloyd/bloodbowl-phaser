import { freshSpend, spend } from "../../../src/game/rules/turnSpend";
import { fixtureValue } from "../../../src/testing/fixtureValue";
import { describe, it, expect } from "vitest";
import {
  type ActionAvailability,
  type ActionAvailabilityInput,
  type TurnFlags,
  actsFromHere,
  canBlitzTo,
  canFoulFrom,
  computeActionAvailability,
  restrictAvailability,
  usesBaseMove,
} from "../../../src/game/rules/actionAvailability";
import {
  type Player,
  PlayerStatus,
  PlayerCondition,
} from "../../../src/types/Player";
import { SkillType, getSkill } from "../../../src/types/Skills";
import { type ActionType } from "../../../src/types/events";

const P = (over: Partial<Player>): Player =>
  ({
    id: "p",
    teamId: "team1",
    playerName: "P",
    status: PlayerStatus.ACTIVE,
    hasActed: false,
    skills: [],
    keywords: [],
    stats: { MA: 6, ST: 3, AG: 3, PA: 3, AV: 8 },
    ...over,
  }) as Player;

const rightStuffMate = (): Player =>
  P({
    id: "m",
    gridPosition: { x: 6, y: 5 },
    status: PlayerStatus.ACTIVE,
    skills: [getSkill(SkillType.RIGHT_STUFF)],
    stats: { MA: 6, ST: 2, AG: 3, PA: 3, AV: 7 },
  });

const noTurn: TurnFlags = {
  spend: freshSpend(),
  hasThrownTeamMate: false,
  hasKickedTeamMate: false,
};

const base = (): ActionAvailabilityInput => ({
  player: P({ gridPosition: { x: 5, y: 5 } }),
  ballPosition: null,
  opponents: new Array<Player>(),
  teammates: new Array<Player>(),
  reachable: new Array<{ x: number; y: number; cost?: number }>(),
  turn: { ...noTurn },
  hasMovedInAction: false,
});

describe("computeActionAvailability", () => {
  it("offers Block when adjacent to a Standing opponent and not yet moved", () => {
    const input = base();
    input.opponents = [
      P({ id: "e", teamId: "team2", gridPosition: { x: 6, y: 5 } }),
    ];
    expect(computeActionAvailability(input).block).toBe(true);

    input.hasMovedInAction = true;
    expect(computeActionAvailability(input).block).toBe(false);
  });

  it("hides Block when the adjacent opponent is down", () => {
    const input = base();
    input.opponents = [
      P({
        id: "e",
        teamId: "team2",
        gridPosition: { x: 6, y: 5 },
        status: PlayerStatus.PRONE,
      }),
    ];
    expect(computeActionAvailability(input).block).toBe(false);
  });

  it.each([
    {
      name: "offers Jump over an adjacent Prone player with an empty landing square",
      skills: [],
      status: PlayerStatus.PRONE,
      square: { x: 6, y: 5 },
      expected: true,
    },
    {
      name: "hides Jump when the only adjacent player is Standing (needs Leap/Pogo)",
      skills: [],
      status: PlayerStatus.ACTIVE,
      square: { x: 6, y: 5 },
      expected: false,
    },
    {
      name: "offers Jump over a Standing player when the jumper has Leap",
      skills: [getSkill(SkillType.LEAP)],
      status: PlayerStatus.ACTIVE,
      square: { x: 6, y: 5 },
      expected: true,
    },
    {
      name: "offers Jump over a diagonally-adjacent downed player (push-back squares)",
      skills: [],
      status: PlayerStatus.PRONE,
      square: { x: 6, y: 6 },
      expected: true,
    },
  ])("$name", ({ skills, status, square, expected }) => {
    const input = base();
    input.player = P({ gridPosition: { x: 5, y: 5 }, skills });
    input.opponents = [
      P({ id: "e", teamId: "team2", gridPosition: square, status }),
    ];
    expect(computeActionAvailability(input).jump).toBe(expected);
  });

  it("hides Jump when all three push-back squares beyond the downed player are occupied", () => {
    const input = base();
    input.opponents = [
      P({
        id: "e",
        teamId: "team2",
        gridPosition: { x: 6, y: 5 },
        status: PlayerStatus.PRONE,
      }),

      P({ id: "e2", teamId: "team2", gridPosition: { x: 7, y: 5 } }),
      P({ id: "e3", teamId: "team2", gridPosition: { x: 7, y: 4 } }),
      P({ id: "e4", teamId: "team2", gridPosition: { x: 7, y: 6 } }),
    ];
    expect(computeActionAvailability(input).jump).toBe(false);
  });


  it.each([
    {
      name: "hides Foul when no downed enemy is reachable",
      status: PlayerStatus.PRONE,
      square: { x: 18, y: 9 },
      expected: false,
    },
    {
      name: "shows Foul when a downed enemy is adjacent (or reachable-adjacent)",
      status: PlayerStatus.STUNNED,
      square: { x: 6, y: 5 },
      expected: true,
    },
  ])("$name", ({ status, square, expected }) => {
    const input = base();
    input.opponents = [
      P({ id: "e", teamId: "team2", gridPosition: square, status }),
    ];
    expect(computeActionAvailability(input).foul).toBe(expected);
  });

  it("hides Pass/Hand-off when the player neither holds nor can reach the ball", () => {
    const input = base();
    input.ballPosition = { x: 1, y: 1 };
    const a = computeActionAvailability(input);
    expect(a.pass).toBe(false);
    expect(a.handoff).toBe(false);
  });

  it("shows Pass when holding the ball, but Hand-off only with a reachable team-mate", () => {
    const input = base();
    input.ballPosition = { x: 5, y: 5 };

    expect(computeActionAvailability(input).pass).toBe(true);
    expect(computeActionAvailability(input).handoff).toBe(false);

    input.teammates = [
      P({ id: "m", gridPosition: { x: 6, y: 5 }, status: PlayerStatus.ACTIVE }),
    ];
    expect(computeActionAvailability(input).handoff).toBe(true);
  });

  it("hides Hand-off when the only adjacent team-mate is Distracted (lost its Tackle Zone)", () => {
    const input = base();
    input.ballPosition = { x: 5, y: 5 };
    input.teammates = [
      P({
        id: "m",
        gridPosition: { x: 6, y: 5 },
        status: PlayerStatus.ACTIVE,
        conditions: [{ type: PlayerCondition.DISTRACTED }],
      }),
    ];

    expect(computeActionAvailability(input).pass).toBe(true);
    expect(computeActionAvailability(input).handoff).toBe(false);
  });

  it("offers Pass when the ball is on the floor within reach (move to pick up)", () => {
    const input = base();
    input.ballPosition = { x: 7, y: 5 };
    input.reachable = [{ x: 7, y: 5, cost: 2 }];
    expect(computeActionAvailability(input).pass).toBe(true);
    expect(computeActionAvailability(input).secureBall).toBe(true);
  });

  it("hides Secure the Ball once a team-mate has declared it this Turn", () => {
    const input = base();
    input.ballPosition = { x: 7, y: 5 };
    input.reachable = [{ x: 7, y: 5, cost: 2 }];
    input.turn = { ...noTurn, hasSecuredBall: true };
    expect(computeActionAvailability(input).secureBall).toBe(false);
  });

  it("offers Throw Bomb until a team-mate has thrown one this Turn", () => {
    const input = base();
    input.player = P({
      gridPosition: { x: 5, y: 5 },
      skills: [getSkill(SkillType.BOMBARDIER)],
    });
    expect(computeActionAvailability(input).throwBomb).toBe(true);

    input.turn = { ...noTurn, hasThrownBomb: true };
    expect(computeActionAvailability(input).throwBomb).toBe(false);
  });

  it("gates Blitz on a standing enemy the player can end adjacent to", () => {
    const input = base();
    input.opponents = [
      P({
        id: "e",
        teamId: "team2",
        gridPosition: { x: 9, y: 5 },
        status: PlayerStatus.ACTIVE,
      }),
    ];
    expect(computeActionAvailability(input).blitz).toBe(false);
    input.reachable = [{ x: 8, y: 5, cost: 3 }];
    expect(computeActionAvailability(input).blitz).toBe(true);
  });

  it("offers a special action only with the skill AND an adjacent standing enemy", () => {
    const input = base();
    input.player = P({
      gridPosition: { x: 5, y: 5 },
      skills: [getSkill(SkillType.HYPNOTIC_GAZE)],
    });

    expect(computeActionAvailability(input).gaze).toBe(false);
    input.opponents = [
      P({
        id: "e",
        teamId: "team2",
        gridPosition: { x: 6, y: 5 },
        status: PlayerStatus.ACTIVE,
      }),
    ];
    expect(computeActionAvailability(input).gaze).toBe(true);

    input.player = P({ gridPosition: { x: 5, y: 5 } });
    expect(computeActionAvailability(input).gaze).toBe(false);
  });

  it("offers a Prone player Hypnotic Gaze against a reachable opponent", () => {
    const input = base();
    input.player = P({
      gridPosition: { x: 5, y: 5 },
      status: PlayerStatus.PRONE,
      skills: [getSkill(SkillType.HYPNOTIC_GAZE)],
    });
    input.opponents = [
      P({ id: "e", teamId: "team2", gridPosition: { x: 7, y: 5 } }),
    ];
    expect(computeActionAvailability(input).gaze).toBe(false);
    input.reachable = [{ x: 6, y: 5, cost: 4 }];
    expect(computeActionAvailability(input).gaze).toBe(true);
  });

  it("offers a Prone player Punt with the ball reachable, but not Stab", () => {
    const input = base();
    input.player = P({
      gridPosition: { x: 5, y: 5 },
      status: PlayerStatus.PRONE,
      skills: [getSkill(SkillType.PUNT), getSkill(SkillType.STAB)],
    });
    input.opponents = [
      P({ id: "e", teamId: "team2", gridPosition: { x: 6, y: 5 } }),
    ];
    input.ballPosition = { x: 5, y: 7 };
    input.reachable = [{ x: 5, y: 7, cost: 5 }];
    const availability = computeActionAvailability(input);
    expect(availability.punt).toBe(true);
    expect(availability.stab).toBe(false);
  });

  it("offers typed direct and labelled Blitz replacements for every eligible attack", () => {
    const input = base();
    input.player = P({
      gridPosition: { x: 5, y: 5 },
      skills: [
        getSkill(SkillType.STAB),
        getSkill(SkillType.CHAINSAW),
        getSkill(SkillType.BREATHE_FIRE),
        getSkill(SkillType.MONSTROUS_MOUTH),
        getSkill(SkillType.PROJECTILE_VOMIT),
      ],
    });
    input.opponents = [
      P({
        id: "e",
        teamId: "team2",
        gridPosition: { x: 6, y: 5 },
      }),
    ];

    const availability = computeActionAvailability(input);
    expect(availability.directBlockReplacements).toEqual([
      "stab",
      "chainsaw",
      "breatheFire",
      "chomp",
      "vomit",
    ]);
    expect(availability.blitzBlockReplacements).toEqual([
      "stab",
      "chainsaw",
      "breatheFire",
      "chomp",
      "vomit",
    ]);

    input.turn.spend = spend(input.turn.spend, {
      kind: "blitz",
      against: "team2",
    });
    expect(computeActionAvailability(input).blitzBlockReplacements).toEqual([]);
  });

  it("offers only a Blitz replacement when movement can reach the target", () => {
    const input = base();
    input.player = P({
      gridPosition: { x: 5, y: 5 },
      skills: [getSkill(SkillType.STAB)],
    });
    input.opponents = [
      P({
        id: "e",
        teamId: "team2",
        gridPosition: { x: 9, y: 5 },
      }),
    ];
    input.reachable = [{ x: 8, y: 5 }];

    const availability = computeActionAvailability(input);
    expect(availability.directBlockReplacements).toEqual([]);
    expect(availability.blitzBlockReplacements).toEqual(["stab"]);
  });

  it("shows nothing actionable once the player has acted", () => {
    const input = base();
    input.player = P({ gridPosition: { x: 5, y: 5 }, hasActed: true });
    input.ballPosition = { x: 5, y: 5 };
    const a = computeActionAvailability(input);
    expect(a.pass).toBe(false);
    expect(a.move).toBe(false);
  });

  it("marks Stand Up for a prone player", () => {
    const input = base();
    input.player = P({
      gridPosition: { x: 5, y: 5 },
      status: PlayerStatus.PRONE,
    });
    expect(computeActionAvailability(input).standUp).toBe(true);
  });

  it("offers Throw Team-mate only with the trait AND an adjacent Right-Stuff mate (ST<=3)", () => {
    const input = base();
    input.player = P({
      gridPosition: { x: 5, y: 5 },
      skills: [getSkill(SkillType.THROW_TEAM_MATE)],
    });

    input.teammates = [rightStuffMate()];
    expect(computeActionAvailability(input).throwTeammate).toBe(true);

    fixtureValue(input.teammates[0]).stats.ST = 4;
    expect(computeActionAvailability(input).throwTeammate).toBe(false);

    fixtureValue(input.teammates[0]).stats.ST = 2;
    fixtureValue(input.teammates[0]).skills = [];
    expect(computeActionAvailability(input).throwTeammate).toBe(false);
  });

  it("does not offer Throw Team-mate to a player without the trait", () => {
    const input = base();
    input.teammates = [rightStuffMate()];
    expect(computeActionAvailability(input).throwTeammate).toBe(false);
  });

  it("offers Kick Team-mate to a Kick-Team-mate player with an eligible adjacent mate", () => {
    const input = base();
    input.player = P({
      gridPosition: { x: 5, y: 5 },
      skills: [getSkill(SkillType.KICK_TEAM_MATE)],
    });
    input.teammates = [rightStuffMate()];
    expect(computeActionAvailability(input).kickTeammate).toBe(true);
    expect(computeActionAvailability(input).throwTeammate).toBe(false);
  });
});

const offered = (availability: ActionAvailability) =>
  Object.entries(availability)
    .flatMap(([action, can]) => (can === true ? [action] : []))
    .sort((a, b) => a.localeCompare(b));

const enemyAt = (x: number, y: number, status: PlayerStatus = PlayerStatus.ACTIVE) =>
  P({ id: `enemy-${String(x)}-${String(y)}`, teamId: "team2", gridPosition: { x, y }, status });
const mate = P({ id: "m", gridPosition: { x: 4, y: 5 } });
const NEXT = [enemyAt(6, 5)];
const DOWN = [enemyAt(6, 5, PlayerStatus.PRONE)];
const AT_FEET = { x: 5, y: 5 };
const LOOSE = { x: 7, y: 5 };
const skilled = (...skills: SkillType[]) => ({ skills: skills.map((skill) => getSkill(skill)) });
const spent = (action: Parameters<typeof spend>[1]) => ({ ...noTurn, spend: spend(freshSpend(), action) });

interface Situation {
  is: string;
  player?: Partial<Player>;
  board?: Partial<ActionAvailabilityInput>;
  can: string[];
}

const inSituation = ({ player = {}, board = {} }: Omit<Situation, "is" | "can">): ActionAvailabilityInput => ({
  ...base(),
  player: P({ gridPosition: { x: 5, y: 5 }, ...player }),
  ...board,
});

const EVERYTHING: ActionAvailability = {
  move: true,
  block: true,
  multipleBlock: true,
  jump: true,
  blitz: true,
  pass: true,
  punt: true,
  handoff: true,
  foul: true,
  standUp: true,
  secureBall: true,
  stab: true,
  breatheFire: true,
  vomit: true,
  gaze: true,
  chomp: true,
  chainsaw: true,
  throwTeammate: true,
  kickTeammate: true,
  throwBomb: true,
  ballAndChain: true,
  directBlockReplacements: [],
  blitzBlockReplacements: [],
};

describe("everything a player can do, and nothing else", () => {
  it("offers a player in the dugout nothing", () => {
    const input = inSituation({ board: { opponents: NEXT, ballPosition: AT_FEET } });
    delete input.player.gridPosition;
    expect(offered(computeActionAvailability(input))).toEqual([]);
  });

  it.each<Situation>([
    { is: "Stunned", player: { status: PlayerStatus.STUNNED }, board: { opponents: NEXT, ballPosition: AT_FEET }, can: [] },
    { is: "alone", can: ["move"] },
    { is: "next to an opponent", board: { opponents: NEXT }, can: ["blitz", "block", "move"] },
    { is: "next to one, after moving", board: { opponents: NEXT, hasMovedInAction: true }, can: ["move"] },
    { is: "next to one, one Blitz spent", board: { opponents: NEXT, turn: spent({ kind: "blitz", against: "team2" }) }, can: ["block", "move"] },
    { is: "Prone next to an opponent", player: { status: PlayerStatus.PRONE }, board: { opponents: NEXT }, can: ["blitz", "move", "standUp"] },
    {
      is: "Prone with Jump Up",
      player: { status: PlayerStatus.PRONE, ...skilled(SkillType.JUMP_UP) },
      board: { opponents: NEXT },
      can: ["blitz", "block", "move", "standUp"],
    },
    { is: "next to a downed opponent", board: { opponents: DOWN }, can: ["foul", "jump", "move"] },
    { is: "next to a downed one, after moving", board: { opponents: DOWN, hasMovedInAction: true }, can: ["jump", "move"] },
    { is: "next to a downed one, Foul spent", board: { opponents: DOWN, turn: spent({ kind: "foul", against: "team2" }) }, can: ["jump", "move"] },
    { is: "Rooted", player: { conditions: [{ type: PlayerCondition.ROOTED }] }, board: { opponents: DOWN }, can: ["foul"] },
    { is: "held by Chomp", player: { conditions: [{ type: PlayerCondition.CHOMPED }] }, board: { opponents: DOWN }, can: ["foul"] },
    { is: "carrying the ball beside a team-mate", board: { ballPosition: AT_FEET, teammates: [mate] }, can: ["handoff", "move", "pass"] },
    { is: "carrying it, after moving", board: { ballPosition: AT_FEET, teammates: [mate], hasMovedInAction: true }, can: ["move"] },
    { is: "carrying it, Pass spent", board: { ballPosition: AT_FEET, teammates: [mate], turn: spent({ kind: "pass" }) }, can: ["handoff", "move"] },
    { is: "carrying it, Hand-off spent", board: { ballPosition: AT_FEET, teammates: [mate], turn: spent({ kind: "handoff" }) }, can: ["move", "pass"] },
    { is: "carrying it with My Ball", player: skilled(SkillType.MY_BALL), board: { ballPosition: AT_FEET, teammates: [mate] }, can: ["move"] },
    { is: "in the ball's column", board: { ballPosition: { x: 5, y: 9 }, reachable: [{ x: 5, y: 8 }, { x: 6, y: 9 }] }, can: ["move"] },
    { is: "in the ball's row", board: { ballPosition: { x: 9, y: 5 } }, can: ["move"] },
    { is: "near a loose ball", board: { ballPosition: LOOSE, reachable: [LOOSE] }, can: ["move", "pass", "secureBall"] },
    { is: "Unsteady near a loose ball", player: skilled(SkillType.UNSTEADY), board: { ballPosition: LOOSE, reachable: [LOOSE] }, can: ["move", "pass"] },
    {
      is: "near a loose ball an opponent guards",
      board: { ballPosition: LOOSE, reachable: [LOOSE], opponents: [enemyAt(8, 5)] },
      can: ["blitz", "move", "pass"],
    },
    {
      is: "next to two opponents with Multiple Block",
      player: skilled(SkillType.MULTIPLE_BLOCK),
      board: { opponents: [...NEXT, enemyAt(6, 6)] },
      can: ["blitz", "block", "move", "multipleBlock"],
    },
    {
      is: "next to two with Multiple Block, after moving",
      player: skilled(SkillType.MULTIPLE_BLOCK),
      board: { opponents: [...NEXT, enemyAt(6, 6)], hasMovedInAction: true },
      can: ["move"],
    },
    {
      is: "next to one of two with Multiple Block",
      player: skilled(SkillType.MULTIPLE_BLOCK),
      board: { opponents: [...NEXT, enemyAt(7, 7)] },
      can: ["blitz", "block", "move"],
    },
    { is: "a Punter with the ball", player: skilled(SkillType.PUNT), board: { ballPosition: AT_FEET }, can: ["move", "pass", "punt"] },
    { is: "a Punter, Punt spent", player: skilled(SkillType.PUNT), board: { ballPosition: AT_FEET, turn: { ...noTurn, hasPunted: true } }, can: ["move", "pass"] },
    { is: "a Punter without the ball", player: skilled(SkillType.PUNT), can: ["move"] },
    { is: "a Bombardier", player: skilled(SkillType.BOMBARDIER), can: ["move", "throwBomb"] },
    { is: "a Bombardier, after moving", player: skilled(SkillType.BOMBARDIER), board: { hasMovedInAction: true }, can: ["move"] },
    { is: "a Prone Bombardier", player: { status: PlayerStatus.PRONE, ...skilled(SkillType.BOMBARDIER) }, can: ["move", "standUp"] },
    { is: "Ball and Chain", player: skilled(SkillType.BALL_AND_CHAIN), board: { opponents: NEXT, ballPosition: AT_FEET }, can: ["ballAndChain"] },
    { is: "Prone with Ball and Chain", player: { status: PlayerStatus.PRONE, ...skilled(SkillType.BALL_AND_CHAIN) }, can: ["move", "standUp"] },
    { is: "a team-mate thrower", player: skilled(SkillType.THROW_TEAM_MATE), board: { teammates: [mate, rightStuffMate()] }, can: ["move", "throwTeammate"] },
    { is: "a team-mate thrower, throw spent", player: skilled(SkillType.THROW_TEAM_MATE), board: { teammates: [rightStuffMate()], turn: { ...noTurn, hasThrownTeamMate: true } }, can: ["move"] },
    { is: "a team-mate kicker, kick spent", player: skilled(SkillType.KICK_TEAM_MATE), board: { teammates: [rightStuffMate()], turn: { ...noTurn, hasKickedTeamMate: true } }, can: ["move"] },
    { is: "a team-mate kicker out of reach", player: skilled(SkillType.KICK_TEAM_MATE), board: { teammates: [{ ...rightStuffMate(), gridPosition: { x: 9, y: 9 } }] }, can: ["move"] },
    ...([
      [SkillType.STAB, "stab"],
      [SkillType.CHAINSAW, "chainsaw"],
      [SkillType.BREATHE_FIRE, "breatheFire"],
      [SkillType.MONSTROUS_MOUTH, "chomp"],
      [SkillType.PROJECTILE_VOMIT, "vomit"],
    ] as const).map(([skill, action]) => ({
      is: `next to an opponent with ${skill}`,
      player: skilled(skill),
      board: { opponents: NEXT },
      can: ["blitz", "block", action, "move"].sort((a, b) => a.localeCompare(b)),
    })),
    { is: "next to an opponent with Stab, after moving", player: skilled(SkillType.STAB), board: { opponents: NEXT, hasMovedInAction: true }, can: ["move"] },
    {
      is: "Prone next to an opponent with Stab",
      player: { status: PlayerStatus.PRONE, ...skilled(SkillType.STAB) },
      board: { opponents: NEXT },
      can: ["blitz", "move", "standUp"],
    },
  ])("$is: $can", ({ can, ...situation }) => {
    expect(offered(computeActionAvailability(inSituation(situation)))).toEqual(can);
  });
});

describe("a second action after Razzle Dazzle", () => {
  const carrier = { board: { ballPosition: AT_FEET, teammates: [mate], opponents: NEXT } };

  it.each<{ first: ActionType; can: string[] }>([
    { first: "block", can: ["blitz", "handoff", "move", "pass"] },
    { first: "pass", can: ["block"] },
    { first: "move", can: ["block"] },
    { first: "stab", can: ["blitz", "block", "handoff", "move", "pass"] },
  ])("after $first leaves $can", ({ first, can }) => {
    const input = { ...inSituation(carrier), hasMovedInAction: true, secondActionAfter: first };
    expect(offered(computeActionAvailability(input))).toEqual(can);
  });

  it("offers no Stand Up, and drops only the attacks it forbids", () => {
    const prone = inSituation({ player: { status: PlayerStatus.PRONE } });
    expect(offered(computeActionAvailability({ ...prone, secondActionAfter: "block" }))).toEqual(["move"]);

    const attacker = computeActionAvailability(
      inSituation({ player: skilled(SkillType.STAB, SkillType.CHAINSAW), board: { opponents: NEXT } })
    );
    const only = (...allowed: ActionType[]) => restrictAvailability(attacker, (action) => allowed.includes(action));
    expect(only("stab")).toMatchObject({ directBlockReplacements: ["stab"], blitzBlockReplacements: [] });
    expect(only("blitz")).toMatchObject({ directBlockReplacements: [], blitzBlockReplacements: ["stab", "chainsaw"] });
  });

  it.each<{ only: ActionType; leaves: string[] }>([
    { only: "move", leaves: ["jump", "move", "standUp"] },
    { only: "throwTeamMate", leaves: ["kickTeammate", "throwTeammate"] },
    ...([
      "block", "multipleBlock", "blitz", "pass", "punt", "handoff", "foul", "secureBall", "stab",
      "breatheFire", "vomit", "gaze", "chomp", "chainsaw", "throwBomb", "ballAndChain",
    ] as const).map((only) => ({ only, leaves: [only] })),
  ])("keeps $leaves when only $only is allowed", ({ only, leaves }) => {
    expect(offered(restrictAvailability(EVERYTHING, (action) => action === only))).toEqual(leaves);
  });

  it.each<{ allowed: ActionType[]; can: string[] }>([
    { allowed: ["move"], can: ["move", "standUp"] },
    { allowed: ["blitz"], can: [] },
  ])("lets a Prone player stand up only when moving is allowed: $can", ({ allowed, can }) => {
    const prone = computeActionAvailability(inSituation({ player: { status: PlayerStatus.PRONE } }));
    expect(offered(restrictAvailability(prone, (action) => allowed.includes(action)))).toEqual(can);
  });
});

it("offers no attack in a Blitz once the player has moved", () => {
  const input = inSituation({ player: skilled(SkillType.STAB), board: { opponents: NEXT, hasMovedInAction: true } });
  expect(computeActionAvailability(input)).toMatchObject({ directBlockReplacements: [], blitzBlockReplacements: [] });
});

describe("targets from the squares a player can end on", () => {
  const ends = [{ x: 1, y: 1 }, { x: 5, y: 5 }];

  it.each([
    { target: enemyAt(6, 5), blitz: true, foul: false },
    { target: enemyAt(6, 5, PlayerStatus.PRONE), blitz: false, foul: true },
    { target: enemyAt(6, 5, PlayerStatus.STUNNED), blitz: false, foul: true },
    { target: enemyAt(9, 9), blitz: false, foul: false },
    { target: enemyAt(5, 5), blitz: false, foul: false },
    { target: enemyAt(9, 9, PlayerStatus.PRONE), blitz: false, foul: false },
  ])("$target.status at $target.gridPosition: Blitz $blitz, Foul $foul", ({ target, blitz, foul }) => {
    expect([canBlitzTo(target, ends), canFoulFrom(target, ends)]).toEqual([blitz, foul]);
  });

  it.each<{ action: ActionType; situation: Omit<Situation, "is" | "can">; acts: boolean }>([
    { action: "pass", situation: { board: { ballPosition: AT_FEET } }, acts: true },
    { action: "pass", situation: { board: { ballPosition: LOOSE } }, acts: false },
    { action: "pass", situation: { player: { status: PlayerStatus.PRONE }, board: { ballPosition: AT_FEET } }, acts: false },
    { action: "handoff", situation: { board: { ballPosition: AT_FEET, teammates: [mate] } }, acts: true },
    { action: "handoff", situation: { board: { ballPosition: AT_FEET } }, acts: false },
    { action: "foul", situation: { board: { opponents: DOWN } }, acts: true },
    { action: "foul", situation: { board: { opponents: NEXT } }, acts: false },
    { action: "gaze", situation: { player: skilled(SkillType.HYPNOTIC_GAZE), board: { opponents: NEXT } }, acts: true },
    { action: "punt", situation: { player: skilled(SkillType.PUNT), board: { ballPosition: AT_FEET } }, acts: true },
    { action: "throwTeamMate", situation: { player: skilled(SkillType.THROW_TEAM_MATE), board: { teammates: [rightStuffMate()] } }, acts: true },
    { action: "throwTeamMate", situation: { player: skilled(SkillType.KICK_TEAM_MATE), board: { teammates: [rightStuffMate()] } }, acts: true },
    { action: "throwTeamMate", situation: { board: { teammates: [rightStuffMate()] } }, acts: false },
    { action: "block", situation: { board: { opponents: NEXT } }, acts: false },
  ])("$action without another step: $acts", ({ action, situation, acts }) => {
    expect(actsFromHere(action, inSituation(situation))).toBe(acts);
  });

  it.each<[ActionType, boolean]>([
    ["move", true],
    ["secureBall", true],
    ["ballAndChain", false],
    ["block", false],
  ])("%s moves by the normal rules: %s", (action, moves) => {
    expect(usesBaseMove(action)).toBe(moves);
  });
});
