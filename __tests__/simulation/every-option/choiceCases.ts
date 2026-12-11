import type { PendingDecision } from "../../../src/headless/protocol";
import type { PlayerPlacement } from "../../../src/types/Scenario";
import type { RerollSource } from "../../../src/types/decisions";
import { SkillType } from "../../../src/types/Skills";
import {
  type CaseGroup,
  type OptionCase,
  type Plan,
  at,
  blockBy,
  carrierDodges,
  declines,
  dodgesAway,
  ourBlock,
  ourId,
  reach,
  reaction,
  reacts,
} from "./setup";

const S = SkillType;

const theirPush = (
  placements: Pick<Plan["setup"], "team1Placements" | "team2Placements">
): Plan => ({
  setup: { activeTeam: "team2", ...placements },
  script: blockBy(1),
  face: "push",
});

const atTheSideline = (skill: SkillType) =>
  theirPush({
    team1Placements: [at(0, [10, 0], { skills: [skill] }), at(1, [2, 9])],
    team2Placements: [at(0, [10, 1]), at(1, [16, 9], { hasBall: true })],
  });

const trickster = (helpers: PlayerPlacement[]) =>
  theirPush({
    team1Placements: [
      at(0, [10, 5], { skills: [S.TRICKSTER], hasBall: true }),
      at(1, [2, 1]),
    ],
    team2Placements: [at(0, [11, 5]), at(1, [16, 9]), ...helpers],
  });

const offers =
  (rollKind: string, source: RerollSource) => (pending: PendingDecision) =>
    pending.type === "reroll" &&
    pending.rollKind === rollKind &&
    pending.sources.includes(source);

const rushIn: Plan = {
  setup: {
    teamRerolls: { team1: 1, team2: 0 },
    team1Placements: [
      at(0, [16, 5], {
        hasBall: true,
        stats: { MA: 2 },
        skills: [S.SURE_FEET],
      }),
    ],
    team2Placements: [at(0, [5, 5])],
  },
  script: (subject) => [
    { type: "declare-action", playerId: ourId(subject, 0), action: "move" },
    {
      type: "move",
      playerId: ourId(subject, 0),
      path: [
        { x: 17, y: 5 },
        { x: 18, y: 5 },
        { x: 19, y: 5 },
      ],
    },
  ],
};

const leaderDodge = carrierDodges({ team1: 0, team2: 0 }, [
  at(1, [6, 8], { skills: [S.LEADER] }),
]);

const grabOffMarker = (others: PlayerPlacement[]): Plan => ({
  setup: {
    team1Placements: [
      at(0, [11, 2], { skills: [S.GRAB] }),
      at(1, [12, 0], { hasBall: true, stats: { MA: 8, AG: 5 } }),
    ],
    team2Placements: [at(0, [12, 1]), at(1, [13, 2]), ...others],
  },
  script: blockBy(0),
  face: "push",
});

const openPush = (pending: PendingDecision) =>
  pending.type === "push-direction" && pending.options.length > 3;

const UNPRICED = (skill: string) =>
  `the planner does not price ${skill}, so the heuristic accepts every offer`;

const CASES: OptionCase[] = [
  reacts(
    "dives on their carrier who dodges away",
    dodgesAway({ skills: [S.DIVING_TACKLE] }),
    S.DIVING_TACKLE
  ),
  reacts(
    "sidesteps out of a push into the crowd",
    atTheSideline(S.SIDESTEP),
    S.SIDESTEP
  ),
  {
    name: "re-rolls a failed rush into the end zone with Sure Feet, not the team re-roll",
    board: () => reach(rushIn, offers("rush", "skill")),
    wants: () => ({ type: "use-reroll", accept: true, source: "skill" }),
  },
  reacts(
    "taunts their carrier into a ring of our players",
    theirPush({
      team1Placements: [
        at(0, [10, 5], { skills: [S.TAUNT] }),
        at(1, [9, 4]),
        at(2, [9, 6]),
      ],
      team2Placements: [at(0, [11, 5], { hasBall: true }), at(1, [16, 9])],
    }),
    S.TAUNT
  ),
  {
    name: "does not taunt their carrier into our end zone",
    board: () =>
      reach(
        theirPush({
          team1Placements: [
            at(0, [0, 5], { skills: [S.TAUNT] }),
            at(1, [9, 8]),
          ],
          team2Placements: [at(0, [1, 4], { hasBall: true }), at(1, [16, 9])],
        }),
        reaction(S.TAUNT)
      ),
    wants: () => declines,
    gap: { planner: UNPRICED("Taunt") },
  },
  reacts(
    "grips their carrier who dodges away with Tentacles",
    dodgesAway({ skills: [S.TENTACLES], stats: { ST: 5 } }),
    S.TENTACLES
  ),
  {
    name: "spends the Leader re-roll on its carrier's failed dodge",
    board: () => reach(leaderDodge, offers("dodge", "team")),
    wants: () => ({ type: "use-reroll", accept: true }),
  },
  {
    name: "grabs the marker off its carrier into a square that frees the carrier",
    board: () => reach(grabOffMarker([]), openPush),
    wants: () => ({ type: "choose-push-direction", x: 12, y: 2 }),
  },
  {
    name: "grabs the marker to the sideline when another player still marks the carrier",
    board: () => reach(grabOffMarker([at(2, [11, 1])]), openPush),
    wants: () => ({ type: "choose-push-direction", x: 11, y: 0 }),
    plannerOnly:
      "playouts to the final whistle put pushing to (11,0) within 0.04 of pushing to (12,2), smaller than the noise of Hard at the lab's four samples; Hard takes (11,0) on 14 of 20 seeds",
  },
  reacts(
    "re-rolls a Player Down on a hated defender",
    ourBlock([{ type: S.HATRED, parameter: "all" }]),
    S.HATRED
  ),
  reacts(
    "slips with Trickster away from the attacker's assists",
    trickster([at(2, [9, 6]), at(3, [10, 6])]),
    S.TRICKSTER
  ),
  {
    name: "does not slip with Trickster into the attacker's assists",
    board: () =>
      reach(trickster([at(2, [9, 3]), at(3, [10, 3])]), reaction(S.TRICKSTER)),
    wants: () => declines,
    plannerOnly:
      "the edge of one block die against two is smaller than the noise of Hard at the lab's four samples",
  },
  reacts(
    "stands firm against a push into the crowd",
    atTheSideline(S.STAND_FIRM),
    S.STAND_FIRM
  ),
];

export const CHOICES: CaseGroup = {
  title: "chooses every choice skill",
  cases: CASES,
};
