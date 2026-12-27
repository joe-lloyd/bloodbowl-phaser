import { beforeEach, describe, expect, it } from "vitest";
import { getRosterByRosterName } from "../../../src/data/RosterTemplates";
import { SetupPhaseHandler } from "../../../src/game/controllers/handlers/SetupPhaseHandler";
import { FormationManager } from "../../../src/game/managers/FormationManager";
import { movePlayerToBox } from "../../../src/game/rules/playerLocation";
import { TeamFactory } from "../../../src/game/TeamFactory";
import { HeadlessGame } from "../../../src/headless/HeadlessGame";
import { fixtureValue } from "../../../src/testing/fixtureValue";
import { GameEventNames } from "../../../src/types/events";
import { createPlayer } from "../../../src/types/Player";
import {
  addPlayerToTeam,
  createTeam,
  RosterName,
  type Team,
} from "../../../src/types/Team";

const GOBLIN = "Goblin Lineman";
const TROLL = "Trained Troll";
const TROLLS_FIRST = [
  TROLL,
  TROLL,
  GOBLIN,
  GOBLIN,
  GOBLIN,
  GOBLIN,
  GOBLIN,
  "Pogoer",
  GOBLIN,
];

function goblins(name: string, positions: readonly string[]): Team {
  const team = createTeam(
    name,
    RosterName.GOBLIN,
    { primary: 0, secondary: 0 },
    0
  );
  const { playerTemplates } = getRosterByRosterName(RosterName.GOBLIN);
  for (const [index, position] of positions.entries()) {
    const template = fixtureValue(
      playerTemplates.find(({ positionName }) => positionName === position)
    );
    addPlayerToTeam(team, createPlayer(template, team.id, index + 1));
  }
  return team;
}

const nothing = () => undefined;

async function kickingSetup(team: Team) {
  const rival = TeamFactory.createTestTeam(RosterName.HUMAN, "Rivals", 0x0000cc);
  const game = new HeadlessGame({ seed: 5, teams: [team, rival] });
  await game.execute({ type: "start-setup", kickingTeamId: team.id });
  const { eventBus, gameService, teams } = game.ctx;
  const handler = new SetupPhaseHandler(
    {
      teams,
      kickingTeam: teams[0],
      receivingTeam: teams[1],
      celebrateDugout: () => Promise.resolve(),
      disableSetupInteraction: nothing,
      enablePlacement: nothing,
      highlightSetupZone: nothing,
      refreshDugouts: nothing,
      formationManager: new FormationManager(),
      placementController: { clearPlacements: nothing, syncFromTeam: nothing },
    },
    gameService,
    eventBus
  );
  handler.enter();
  return {
    players: teams[0].players,
    place: (index: number, x: number, y: number) =>
      gameService.placePlayer(fixtureValue(teams[0].players[index]).id, x, y),
    canConfirm: () => gameService.getSetupStatus(team.id)?.canConfirm,
    press: (action: "save" | "load") => {
      eventBus.emit(GameEventNames.UI_SetupAction, { action, name: "Mine" });
    },
    standing: () =>
      Object.fromEntries(
        teams[0].players.flatMap(({ gridPosition, number, positionName }) =>
          gridPosition
            ? [
                [
                  `${String(gridPosition.x)},${String(gridPosition.y)}`,
                  `${String(number)} ${positionName}`,
                ],
              ]
            : []
        )
      ),
  };
}

const SAVED = {
  "6,5": "1 Trained Troll",
  "6,4": "3 Goblin Lineman",
  "6,6": "4 Goblin Lineman",
  "4,2": "5 Goblin Lineman",
  "4,8": "6 Goblin Lineman",
  "2,4": "7 Goblin Lineman",
  "2,6": "8 Pogoer",
};

async function saveMine(team: Team) {
  const setup = await kickingSetup(team);
  setup.place(0, 6, 5);
  setup.place(2, 6, 4);
  setup.place(3, 6, 6);
  setup.place(4, 4, 2);
  setup.place(5, 4, 8);
  setup.place(6, 2, 4);
  setup.place(7, 2, 6);
  expect(setup.standing()).toEqual(SAVED);
  setup.press("save");
  return setup;
}

describe("loading a formation the coach saved", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it.each([
    { out: "a Goblin at the back", index: 6, square: "2,4", standIn: "9 Goblin Lineman" },
    { out: "the only Pogoer", index: 7, square: "2,6", standIn: "9 Goblin Lineman" },
    { out: "the Troll on the line", index: 0, square: "6,5", standIn: "2 Trained Troll" },
  ])("keeps everyone else and sends the right reserve in for $out", async ({ index, square, standIn }) => {
    const setup = await saveMine(goblins("Mine", TROLLS_FIRST));
    movePlayerToBox(fixtureValue(setup.players[index]), { box: "ko" });
    setup.press("load");
    expect(setup.standing()).toEqual({ ...SAVED, [square]: standIn });
  });

  it("moves someone up to the line when a player there is out and nobody is in reserve", async () => {
    const setup = await saveMine(goblins("Mine", TROLLS_FIRST));
    for (const index of [0, 1, 8]) {
      movePlayerToBox(fixtureValue(setup.players[index]), { box: "ko" });
    }
    setup.press("load");
    expect(setup.standing()).toEqual({
      "6,5": "5 Goblin Lineman",
      "6,4": "3 Goblin Lineman",
      "6,6": "4 Goblin Lineman",
      "4,8": "6 Goblin Lineman",
      "2,4": "7 Goblin Lineman",
      "2,6": "8 Pogoer",
    });
    expect(setup.canConfirm()).toBe(true);
  });

  it("keeps everyone on their own square after a player has left the team", async () => {
    const team = goblins("Mine", TROLLS_FIRST);
    await saveMine(team);
    const smaller = {
      ...team,
      players: team.players.filter(({ number }) => number !== 2),
    };
    const setup = await kickingSetup(smaller);
    setup.press("load");
    expect(setup.standing()).toEqual(SAVED);
  });

  it("puts each position on its square, with the Captain playing, for another team of the same race", async () => {
    await saveMine(goblins("Mine", TROLLS_FIRST));
    const others = goblins("Others", [...TROLLS_FIRST].reverse());
    fixtureValue(others.players[6]).teamCaptain = true;
    const setup = await kickingSetup(others);
    setup.press("load");
    expect(setup.standing()).toEqual({
      "6,5": "8 Trained Troll",
      "6,4": "7 Goblin Lineman",
      "6,6": "1 Goblin Lineman",
      "4,2": "3 Goblin Lineman",
      "4,8": "4 Goblin Lineman",
      "2,4": "5 Goblin Lineman",
      "2,6": "2 Pogoer",
    });
  });

  it("still loads a formation saved by place in the roster", async () => {
    const setup = await kickingSetup(goblins("Mine", TROLLS_FIRST));
    localStorage.setItem(
      "bloodbowl_formations",
      JSON.stringify({
        "Goblin:left": [
          {
            name: "Mine",
            positions: [
              { playerId: "0", x: 6, y: 5 },
              { playerId: "2", x: 6, y: 4 },
              { playerId: "3", x: 6, y: 6 },
              { playerId: "4", x: 4, y: 2 },
              { playerId: "5", x: 4, y: 8 },
              { playerId: "6", x: 2, y: 4 },
              { playerId: "7", x: 2, y: 6 },
            ],
          },
        ],
      })
    );
    setup.press("load");
    expect(setup.standing()).toEqual(SAVED);
  });
});
