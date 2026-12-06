import { parseJson } from "../../src/boundary/json";
import { z } from "zod";
import { fixtureValue } from "../../src/testing/fixtureValue";
import { describe, expect, it } from "vitest";
import { HeadlessGame } from "../../src/headless/HeadlessGame";
import { InjuryOperation } from "../../src/game/operations/InjuryOperation";
import { GamePhase, SubPhase } from "../../src/types/GameState";
import { InjuryType, PlayerStatus } from "../../src/types/Player";
import { RosterName, calculateTeamValue } from "../../src/types/Team";
import { SkillType, getSkill } from "../../src/types/Skills";
import { createMatchSave } from "../../src/headless/serialization";
import { GameEventNames } from "../../src/types/events";
import {
  canKeepRaisedDead,
  offerRaisedDeadRecruit,
  resolveRaisedDeadRecruit,
} from "../../src/game/rules/raiseDead";
import {
  dehydrateTeam,
  readStoredTeam,
} from "../../src/data/persistence/teamPersistence";
import { eligibleSkillSelectionPlayers } from "../../src/game/progression/advancementModes";
import { LockstepSession } from "../../src/network/LockstepSession";
import { createInMemoryTransportPair } from "../../src/network/transport";
import { stateChecksum } from "../../src/headless/checksum";
import { forceDice } from "../utils/test-helpers";

const noop = () => undefined;

const DEATH = [6, 6];

function newGame(roster: RosterName = RosterName.TOMB_KINGS) {
  return new HeadlessGame({
    seed: 1,
    progressionEnabled: true,
    scenario: {
      id: "raise-the-dead",
      name: "Raise the Dead",
      description: "An opposition player dies during a Sevens match",
      setup: {
        team1Roster: roster,
        team2Roster: RosterName.HUMAN,
        team1Placements: [{ playerIndex: 0, x: 4, y: 5 }],
        team2Placements: [
          { playerIndex: 0, x: 5, y: 5 },
          { playerIndex: 1, x: 7, y: 5 },
        ],
        activeTeam: "team1",
        phase: GamePhase.PLAY,
        subPhase: SubPhase.TURN_RECEIVING,
      },
    },
  });
}

async function injure(
  game: HeadlessGame,
  playerId: string,
  dice: number[] = DEATH
) {
  forceDice(game.ctx.rng, dice);
  let decisionRaised: () => void = noop;
  const decision = new Promise<void>((resolve) => {
    decisionRaised = resolve;
  });
  game.ctx.eventBus.on(GameEventNames.DecisionRequested, decisionRaised);
  game.ctx.gameService.flowManager.add(new InjuryOperation(playerId));
  await Promise.race([game.ctx.gameService.flowManager.whenIdle(), decision]);
  game.ctx.eventBus.off(GameEventNames.DecisionRequested, decisionRaised);
}

type Ineligible = "strength" | "stunty" | "own team" | "no special rule";

function ineligibleVictim(reason: Ineligible) {
  const game = newGame(
    reason === "no special rule" ? RosterName.HUMAN : RosterName.TOMB_KINGS
  );
  const victim = fixtureValue(
    reason === "own team"
      ? game.ctx.teams[0].players[0]
      : game.ctx.teams[1].players[0]
  );
  if (reason === "strength") victim.stats.ST = 5;
  else if (reason === "stunty") victim.skills.push(getSkill(SkillType.STUNTY));
  else if (reason === "own team") victim.skills = [];
  return { game, victim };
}

describe("Masters of Undeath in Sevens", () => {
  it("raises a Skeleton in Reserves even when the death has no killer", async () => {
    const game = newGame();
    const size = game.ctx.teams[0].players.length;
    await injure(game, fixtureValue(game.ctx.teams[1].players[0]).id);
    expect(game.ctx.teams[0].players).toHaveLength(size + 1);
    const raised = fixtureValue(game.ctx.teams[0].players.at(-1));
    expect(raised.positionName).toBe("Skeleton Lineman");
    expect(raised.status).toBe(PlayerStatus.RESERVE);
    expect(raised.gridPosition).toBeUndefined();
    expect(raised.stats).toEqual({ MA: 5, ST: 3, AG: 4, PA: 6, AV: 8 });
  });

  it.each([
    { total: 10, dice: [5, 5, 5, 5] },
    { total: 11, dice: [5, 6, 5, 6] },
  ])(
    "does not raise anyone for injury total $total",
    async ({ dice }) => {
      const game = newGame();
      const size = game.ctx.teams[0].players.length;
      await injure(
        game,
        fixtureValue(game.ctx.teams[1].players[0]).id,
        dice
      );
      expect(game.ctx.teams[0].players).toHaveLength(size);
    }
  );

  it.each(["strength", "stunty", "own team", "no special rule"] as const)(
    "does not raise an ineligible victim: %s",
    async (reason) => {
      const { game, victim } = ineligibleVictim(reason);
      const size = game.ctx.teams[0].players.length;
      await injure(game, victim.id);
      expect(game.ctx.teams[0].players).toHaveLength(size);
    }
  );

  it("preserves the once-per-game limit through a saved match", async () => {
    const game = newGame();
    const size = game.ctx.teams[0].players.length;
    await injure(game, fixtureValue(game.ctx.teams[1].players[0]).id);
    const save = createMatchSave({
      state: game.ctx.gameService.getState(),
      teams: [game.ctx.teams[0], game.ctx.teams[1]],
      drive: {
        kickingTeamId: game.ctx.teams[0].id,
        receivingTeamId: game.ctx.teams[1].id,
      },
      rng: game.ctx.rng.captureState(),
      matchStats: game.ctx.matchStats.captureState(),
    });
    const resumed = new HeadlessGame({ matchSave: save });
    await injure(resumed, fixtureValue(resumed.ctx.teams[1].players[1]).id);
    expect(resumed.ctx.teams[0].players).toHaveLength(size + 1);
  });

  it.each([
    { roll: 4, raised: 0 },
    { roll: 3, raised: 1 },
  ])(
    "waits for the Apothecary, rolling $roll",
    async ({ roll, raised }) => {
      const game = newGame();
      const size = game.ctx.teams[0].players.length;
      game.ctx.teams[1].apothecary = true;
      await injure(
        game,
        fixtureValue(game.ctx.teams[1].players[0]).id,
        [...DEATH, roll]
      );
      expect(game.pendingDecision()?.type).toBe("apothecary");
      expect(game.ctx.teams[0].players).toHaveLength(size);
      const response = await game.execute({
        type: "use-apothecary",
        accept: true,
      });
      expect(response.ok).toBe(true);
      expect(game.ctx.teams[0].players).toHaveLength(size + raised);
    }
  );

  it.each([
    {
      title: "does not raise a player saved by Regeneration",
      strength: 3,
      regenRoll: 4,
      dead: false,
      raised: 0,
    },
    {
      title: "allows an ST 4 victim whose Regeneration fails",
      strength: 4,
      regenRoll: 3,
      dead: true,
      raised: 1,
    },
  ])("$title", async ({ strength, regenRoll, dead, raised }) => {
    const game = newGame();
    const size = game.ctx.teams[0].players.length;
    const victim = fixtureValue(game.ctx.teams[1].players[0]);
    victim.stats.ST = strength;
    victim.skills.push(getSkill(SkillType.REGENERATION));
    await injure(game, victim.id, [...DEATH, regenRoll]);
    expect(victim.injuries.includes(InjuryType.DEAD)).toBe(dead);
    expect(game.ctx.teams[0].players).toHaveLength(size + raised);
  });

  it("records a raised player's subsequent participation and touchdown", async () => {
    const game = newGame();
    const size = game.ctx.teams[0].players.length;
    await injure(game, fixtureValue(game.ctx.teams[1].players[0]).id);
    expect(game.ctx.teams[0].players).toHaveLength(size + 1);
    const raised = fixtureValue(game.ctx.teams[0].players.at(-1));
    game.ctx.eventBus.emit(GameEventNames.PlayerPlaced, {
      playerId: raised.id,
      x: 3,
      y: 3,
    });
    game.ctx.eventBus.emit(GameEventNames.Touchdown, {
      teamId: raised.teamId,
      scorerId: raised.id,
      score: 1,
    });
    expect(
      game.ctx.matchStats
        .summary()
        .players.find((p) => p.playerId === raised.id)
    ).toMatchObject({
      participated: true,
      touchdowns: 1,
      sppEarned: 3,
    });
  });

  it("temporarily raises a Lineman even above the Sevens roster limit", async () => {
    const game = newGame();
    const size = game.ctx.teams[0].players.length;
    game.ctx.teams[0].maxRosterSize = size;
    await injure(game, fixtureValue(game.ctx.teams[1].players[0]).id);
    expect(game.ctx.teams[0].players).toHaveLength(size + 1);
  });

  it("restores a missing raised player when an online guest resynchronises", async () => {
    const host = newGame();
    const guest = newGame();
    const original = guest.ctx.teams[0].players[0];
    const originalRoster = guest.ctx.teams[0].players;
    await injure(host, fixtureValue(host.ctx.teams[1].players[0]).id);
    const raised = fixtureValue(host.ctx.teams[0].players.at(-1));
    const [hostEnd, guestEnd] = createInMemoryTransportPair();
    let restored: () => void = noop;
    const done = new Promise<void>((resolve) => {
      restored = resolve;
    });
    const hostSession = new LockstepSession({
      transport: hostEnd,
      game: host,
      selfId: "host",
      myTeamId: host.ctx.teams[0].id,
      peerTeamId: host.ctx.teams[1].id,
      hostTeamId: host.ctx.teams[0].id,
    });
    const guestSession = new LockstepSession({
      transport: guestEnd,
      game: guest,
      selfId: "guest",
      myTeamId: guest.ctx.teams[1].id,
      peerTeamId: guest.ctx.teams[0].id,
      hostTeamId: guest.ctx.teams[0].id,
      onResynced: restored,
    });
    try {
      await guestSession.requestResync();
      await done;
      expect(guest.ctx.teams[0].players.find((p) => p.id === raised.id)).toEqual({
        ...raised,
        conditions: [],
      });
      expect(guest.ctx.teams[0].players[0]).toBe(original);
      expect(guest.ctx.teams[0].players).toBe(originalRoster);
      expect(stateChecksum(guest)).toBe(stateChecksum(host));
    } finally {
      hostSession.close();
      guestSession.close();
    }
  });
});

async function offer() {
  const game = newGame();
  const team = game.ctx.teams[0];
  team.advancementMode = "advanced-league";
  await injure(game, fixtureValue(game.ctx.teams[1].players[0]).id);
  const raised = fixtureValue(team.players.at(-1));
  expect(raised.positionName).toBe("Skeleton Lineman");
  offerRaisedDeadRecruit(team, raised.id);
  const pending = team.pendingDevelopment?.find(
    (entry) => entry.kind === "raised-dead-recruit"
  );
  if (pending?.kind !== "raised-dead-recruit")
    throw new Error("No recruitment offer");
  return { team, raised, pending };
}

async function temporaryRecruitAfter(reason: "matched-play" | "dead") {
  const { team, raised, pending } = await offer();
  team.pendingDevelopment = [];
  if (reason === "matched-play") team.advancementMode = "matched-play";
  else raised.injuries.push(InjuryType.DEAD);
  offerRaisedDeadRecruit(team, raised.id);
  return { team, raised, pending };
}

describe("Raised Lineman post-match recruitment", () => {
  it("persists the choice without charging treasury and keeps the player's full value", async () => {
    const { team, raised, pending } = await offer();
    const treasury = team.treasury;
    const loaded = readStoredTeam(
      parseJson(
        JSON.stringify(dehydrateTeam(team)),
        z.record(z.string(), z.unknown())
      )
    ).team;
    expect(loaded.pendingDevelopment).toContainEqual(pending);
    resolveRaisedDeadRecruit(loaded, pending, true);
    expect(loaded.treasury).toBe(treasury);
    const hired = fixtureValue(loaded.players.find((p) => p.id === raised.id));
    expect(hired.cost + hired.teamValue).toBe(40_000);
    expect(loaded.teamValue).toBe(320_000);
    expect(loaded.pendingDevelopment).toEqual([]);
  });

  it("lets the coach decline without firing an existing roster player", async () => {
    const { team, raised, pending } = await offer();
    const others = team.players
      .filter((p) => p.id !== raised.id)
      .map((p) => p.id);
    resolveRaisedDeadRecruit(team, pending, false);
    expect(team.players.map((p) => p.id)).toEqual(others);
    expect(team.pendingDevelopment).toEqual([]);
  });

  it("refuses to hire into a full roster and still permits release", async () => {
    const { team, raised, pending } = await offer();
    team.maxRosterSize = team.players.length - 1;
    expect(canKeepRaisedDead(team, raised.id)).toBe(false);
    expect(() => {
      resolveRaisedDeadRecruit(team, pending, true);
    }).toThrow("no room");
    expect(team.pendingDevelopment).toContainEqual(pending);
    resolveRaisedDeadRecruit(team, pending, false);
    expect(team.players).toHaveLength(team.maxRosterSize);
  });

  it("does not count departing Journeymen or dead players against hiring space", async () => {
    const { team, raised, pending } = await offer();
    team.maxRosterSize = team.players.length - 2;
    fixtureValue(team.players[0]).injuries.push(InjuryType.DEAD);
    fixtureValue(team.players[1]).playerKind = "journeyman";
    expect(canKeepRaisedDead(team, raised.id)).toBe(true);
    resolveRaisedDeadRecruit(team, pending, true);
    const loaded = readStoredTeam(
      parseJson(
        JSON.stringify(dehydrateTeam(team)),
        z.record(z.string(), z.unknown())
      )
    ).team;
    expect(loaded.players).toHaveLength(team.maxRosterSize);
    expect(loaded.players.map((p) => p.id)).toContain(raised.id);
  });

  it.each(["matched-play", "dead"] as const)(
    "releases a temporary recruit after %s",
    async (reason) => {
      const { team, raised, pending } = await temporaryRecruitAfter(reason);
      expect(team.players.map((p) => p.id)).not.toContain(raised.id);
      expect(team.pendingDevelopment).not.toContainEqual(pending);
    }
  );

  it("does not duplicate a persisted offer on repeated confirmation", async () => {
    const { team, raised, pending } = await offer();
    offerRaisedDeadRecruit(team, raised.id);
    expect(team.pendingDevelopment).toEqual([pending]);
  });

  it("offers development only after the recruit has been hired", async () => {
    const { team, raised, pending } = await offer();
    expect(eligibleSkillSelectionPlayers(team)).not.toContain(raised.id);
    resolveRaisedDeadRecruit(team, pending, true);
    expect(eligibleSkillSelectionPlayers(team)).toContain(raised.id);
  });

  it("clears any advancement work for a declined recruit", async () => {
    const { team, raised, pending } = await offer();
    fixtureValue(team.pendingDevelopment).push({
      id: "raised-advancement",
      kind: "advanced-league-advancement",
      playerId: raised.id,
      createdAt: 1,
    });
    resolveRaisedDeadRecruit(team, pending, false);
    expect(team.pendingDevelopment).toEqual([]);
  });

  it("preserves the free recruit for a legacy team without an advancement mode", async () => {
    const { team, raised } = await offer();
    delete team.advancementMode;
    team.pendingDevelopment = [];
    offerRaisedDeadRecruit(team, raised.id);
    expect(team.players.map((p) => p.id)).toContain(raised.id);
    expect(team.pendingDevelopment).toContainEqual(
      expect.objectContaining({
        kind: "raised-dead-recruit",
        playerId: raised.id,
      })
    );
  });

  it("excludes the unhired recruit from current and persisted team value", async () => {
    const { team, pending } = await offer();
    expect(calculateTeamValue(team)).toBe(280_000);
    const loaded = readStoredTeam(
      parseJson(
        JSON.stringify(dehydrateTeam(team)),
        z.record(z.string(), z.unknown())
      )
    ).team;
    expect(loaded.teamValue).toBe(280_000);
    resolveRaisedDeadRecruit(loaded, pending, true);
    expect(loaded.teamValue).toBe(320_000);
  });

  it("refuses to field an unhired recruit in a subsequent local match", async () => {
    const { team, raised } = await offer();
    const game = new HeadlessGame({
      teams: [team, newGame().ctx.teams[1]],
      seed: 1,
    });
    expect(
      await game.execute({
        type: "start-setup",
        kickingTeamId: team.id,
      })
    ).toMatchObject({ ok: true });
    expect(
      game.ctx.gameService.getSetupStatus(team.id)?.availablePlayerCount
    ).toBe(7);
    const placed = await game.execute({
      type: "place-player",
      playerId: raised.id,
      x: 5,
      y: 4,
    });
    expect(placed.ok).toBe(false);
    expect(placed.reason).toContain("not available");
  });

  it("fills a short-handed team with a Journeyman instead of fielding the unhired recruit", async () => {
    const { team } = await offer();
    team.players.shift();
    const game = new HeadlessGame({
      teams: [team, newGame().ctx.teams[1]],
      seed: 1,

      paysWinnings: true,
    });
    await game.execute({
      type: "start-setup",
      kickingTeamId: team.id,
    });
    expect(
      game.ctx.teams[0].players.filter((p) => p.playerKind === "journeyman")
    ).toHaveLength(1);
    expect(
      game.ctx.gameService.getSetupStatus(team.id)?.availablePlayerCount
    ).toBe(7);
  });
});
