import { fixtureValue } from "../../src/testing/fixtureValue";
import { describe, expect, it } from "vitest";
import { HeadlessGame } from "../../src/headless/HeadlessGame";
import { type CommandResponse, type PendingDecision } from "../../src/headless/protocol";
import { GamePhase } from "../../src/types/GameState";
import { GameEventNames } from "../../src/types/events";
import { type Player } from "../../src/types/Player";
import {
  INTERACTIVE_KICKOFF_EVENTS,
  KICKOFF_EVENT_MEANING,
  KICKOFF_TABLE,
  KickoffEvent,
} from "../../src/game/kickoff/kickoffEvents";
import {
  effectiveAV,
  effectiveMA,
  getDriveEffects,
} from "../../src/game/kickoff/driveEffects";
import { SkillType, getSkill } from "../../src/types/Skills";
import { kickoffScenario, kick, findEveryEvent } from "./kickoffKicks";

const SEVENS_STEPS = Object.values(KICKOFF_TABLE).filter((event) =>
  INTERACTIVE_KICKOFF_EVENTS.has(event)
);

const FRENZY_CHARGE_SEED = 2;

function isCheeringLog(eventRecord: CommandResponse["events"][number]) {
  return (
    eventRecord.name === GameEventNames.UI_GameLog &&
    String(eventRecord.data).includes("Cheering Fans")
  );
}

function landingSquareOf(pending: PendingDecision | null) {
  return pending?.type === "kickoff-event" ? pending.landingSquare : undefined;
}

function blockDiceOptions(
  pending: PendingDecision | null
): readonly { type: string }[] {
  return pending?.type === "block-dice" ? pending.options : [];
}

function isOffSquare(square: { x: number; y: number }) {
  return (player: Player) => {
    const at = player.gridPosition;
    return at !== undefined && (at.x !== square.x || at.y !== square.y);
  };
}

function strictlyInside(player: Player) {
  const x = player.gridPosition?.x;
  return x !== undefined && x > 0 && x < 20;
}

describe("Sevens kickoff events (seeded headless)", () => {
  it("reproduces and applies every result through the headless protocol", async () => {
    const found = await findEveryEvent();
    expect([...found.keys()].sort((a, b) => a.localeCompare(b))).toHaveLength(11);

    for (const [event, run] of found) {
      expect(run.result.meaning).toBe(KICKOFF_EVENT_MEANING[event]);
      expect(run.result.outcome.event).toBe(event);
      expect(Object.keys(run.result.outcome.perTeam).length).toBeGreaterThan(0);
    }

    const theRef = fixtureValue(found.get(KickoffEvent.GET_THE_REF));
    expect(theRef.game.snapshot().bribes).toEqual({ team1: 1, team2: 1 });

    const timeout = fixtureValue(found.get(KickoffEvent.TIME_OUT));
    expect(timeout.game.ctx.gameService.getTurnNumber("team1")).toBe(3);

    expect(timeout.game.ctx.gameService.getTurnNumber("team2")).toBe(4);

    const cheering = fixtureValue(found.get(KickoffEvent.CHEERING_FANS));
    expect(
      Object.keys(fixtureValue(cheering.game.snapshot().driveEffects).owedAssists)
        .length
    ).toBeGreaterThan(0);
    const cheeringLogs = cheering.response.events
      .filter((eventRecord) => isCheeringLog(eventRecord))
      .map((eventRecord) => String(eventRecord.data));
    expect(
      cheeringLogs.some((line) => line.includes(cheering.game.ctx.teams[0].name))
    ).toBe(true);
    expect(
      cheeringLogs.some((line) => line.includes(cheering.game.ctx.teams[1].name))
    ).toBe(true);
    expect(cheeringLogs.every((line) => line.includes("D6"))).toBe(true);

    const coaching = fixtureValue(found.get(KickoffEvent.BRILLIANT_COACHING));
    expect(
      Object.values(
        fixtureValue(coaching.game.snapshot().driveEffects).freeRerolls
      ).reduce((sum, count) => sum + count, 0)
    ).toBeGreaterThan(0);

    const weather = fixtureValue(found.get(KickoffEvent.CHANGING_WEATHER));
    expect(
      weather.response.events.some(
        (eventRecord) => eventRecord.name === GameEventNames.WeatherChanged
      )
    ).toBe(true);

    const snack = fixtureValue(found.get(KickoffEvent.DODGY_SNACK));
    const snackEntries = Object.entries(
      fixtureValue(snack.game.snapshot().driveEffects).playerModifiers
    );
    expect(snackEntries.length).toBeGreaterThan(0);
    const snackPlayer = (playerId: string) =>
      fixtureValue(
        [...snack.game.ctx.teams[0].players, ...snack.game.ctx.teams[1].players].find(
          (candidate) => candidate.id === playerId
        )
      );
    const confined = snackEntries.filter(
      ([, modifier]) => modifier.confinedToReserves
    );
    const shrunk = snackEntries.filter(
      ([, modifier]) => !modifier.confinedToReserves
    );
    for (const [playerId] of confined) {
      const player = snackPlayer(playerId);
      expect(player.gridPosition).toBeUndefined();
      expect(player.status).toBe("Reserve");
    }
    for (const [playerId] of shrunk) {
      const player = snackPlayer(playerId);
      expect(effectiveMA(player, snack.game.ctx.gameService.getState())).toBe(
        player.stats.MA - 1
      );
      expect(effectiveAV(player, snack.game.ctx.gameService.getState())).toBe(
        player.stats.AV - 1
      );
    }

    const invasion = fixtureValue(found.get(KickoffEvent.PITCH_INVASION));
    expect(
      invasion.game
        .snapshot()
        .teams.flatMap((team) => team.players)
        .some((player) => player.status === "Stunned")
    ).toBe(true);

    for (const event of SEVENS_STEPS) {
      expect(found.get(event)?.response.pendingDecision).toMatchObject({
        type: "kickoff-event",
        event,
      });
    }

    const quick = fixtureValue(found.get(KickoffEvent.QUICK_SNAP));
    expect(
      quick.response.events.some(
        (eventRecord) => eventRecord.name === GameEventNames.BallKicked
      )
    ).toBe(true);
    expect(
      quick.response.events.some(
        (eventRecord) => eventRecord.name === GameEventNames.KickoffBallLanding
      )
    ).toBe(false);
    const quickSkipped = await quick.game.execute({ type: "kickoff-skip" });
    expect(
      quickSkipped.events.some(
        (eventRecord) => eventRecord.name === GameEventNames.KickoffBallLanding
      )
    ).toBe(true);
    const quickLanding = quickSkipped.events.findIndex(
      (eventRecord) => eventRecord.name === GameEventNames.KickoffBallLanding
    );
    const quickComplete = quickSkipped.events.findIndex(
      (eventRecord) =>
        eventRecord.name === GameEventNames.KickoffSequenceCompleted
    );
    const quickReady = quickSkipped.events.findIndex(
      (eventRecord) => eventRecord.name === GameEventNames.ReadyToStart
    );
    expect(quickLanding).toBeGreaterThanOrEqual(0);
    expect(quickComplete).toBeGreaterThan(quickLanding);
    expect(quickReady).toBeGreaterThan(quickComplete);

    const high = fixtureValue(found.get(KickoffEvent.HIGH_KICK));
    const highBall = high.response.events.findIndex(
      (eventRecord) => eventRecord.name === GameEventNames.BallKicked
    );
    const highStep = high.response.events.findIndex(
      (eventRecord) =>
        eventRecord.name === GameEventNames.KickoffEventStepStarted
    );
    expect(highBall).toBeGreaterThanOrEqual(0);
    expect(highStep).toBeGreaterThan(highBall);
  });

  it("clears unused drive effects and restores effective MA/AV", () => {
    const game = new HeadlessGame({ scenario: kickoffScenario, seed: 1 });
    const player = game.ctx.teams[0].players[0];
    const baseMA = fixtureValue(player).stats.MA;
    const baseAV = fixtureValue(player).stats.AV;
    const effects = getDriveEffects(game.ctx.gameService.getState());
    effects.freeRerolls["team1"] = 1;
    effects.owedAssists["team1"] = { turn: 3, used: false };
    effects.playerModifiers[fixtureValue(player).id] = {
      maModifier: -1,
      avModifier: -1,
    };
    effects.freeRerolls["team2"] = 1;
    game.ctx.teams[1].rerolls = 0;
    expect(
      game.ctx.gameService.getRerollArbiter().teamRerollAvailable("team2")
    ).toBe(true);
    game.ctx.gameService.getRerollArbiter().consumeTeamReroll("team2");
    expect(effects.freeRerolls["team2"]).toBeUndefined();
    expect(game.ctx.teams[1].rerolls).toBe(0);

    game.ctx.gameService.seedTurnCounts(2);
    effects.owedAssists["team2"] = { turn: 2, used: false };
    game.ctx.gameService.endTurn();
    expect(effects.owedAssists["team2"]).toBeUndefined();

    expect(
      effectiveMA(fixtureValue(player), game.ctx.gameService.getState())
    ).toBe(baseMA - 1);
    expect(
      effectiveAV(fixtureValue(player), game.ctx.gameService.getState())
    ).toBe(baseAV - 1);

    game.ctx.gameService.resetDriveState();

    expect(game.snapshot().driveEffects).toEqual({
      freeRerolls: {},
      owedAssists: {},
      playerModifiers: {},
    });
    expect(
      effectiveMA(fixtureValue(player), game.ctx.gameService.getState())
    ).toBe(baseMA);
    expect(
      effectiveAV(fixtureValue(player), game.ctx.gameService.getState())
    ).toBe(baseAV);
  });

  it("resolves High Kick before landing", async () => {
    const found = await findEveryEvent();

    const high = fixtureValue(found.get(KickoffEvent.HIGH_KICK));
    expect(high.game.pendingDecision()).toMatchObject({
      type: "kickoff-event",
    });
    const landing = fixtureValue(landingSquareOf(high.game.pendingDecision()));
    const receiver = fixtureValue(
      high.game.ctx.teams[1].players.find(isOffSquare(landing))
    );
    const selected = await high.game.execute({
      type: "kickoff-select-player",
      playerId: receiver.id,
    });
    expect(selected.ok).toBe(true);
    const placed = await high.game.execute({
      type: "kickoff-place-player",
      playerId: receiver.id,
      x: landing.x,
      y: landing.y,
    });

    expect(placed.ok).toBe(true);
    expect(receiver.gridPosition).toEqual(landing);
  });

  it("lets the charger up now act, whatever turn the stale ledger holds (regression: Charge! click-to-move)", async () => {
    const found = await findEveryEvent();
    const { game } = fixtureValue(found.get(KickoffEvent.CHARGE));
    const gs = game.ctx.gameService;
    const [charger, waiting] = game.ctx.teams[0].players.slice(1, 3);
    const receiver = game.ctx.teams[1].players[1];

    const turn = gs.getState().turn;
    turn.teamId = game.ctx.teams[0].id;
    turn.activatedPlayerIds.add(fixtureValue(charger).id);
    turn.movementUsed.set(
      fixtureValue(charger).id,
      fixtureValue(charger).stats.MA
    );

    await game.execute({
      type: "kickoff-select-player",
      playerId: fixtureValue(charger).id,
    });
    await game.execute({ type: "kickoff-confirm" });

    expect(gs.canActivate(fixtureValue(charger).id)).toBe(true);
    expect(gs.hasPlayerActed(fixtureValue(charger).id)).toBe(false);
    expect(gs.getMovementUsed(fixtureValue(charger).id)).toBe(0);
    expect(gs.canActivate(fixtureValue(waiting).id)).toBe(false);
    expect(gs.canActivate(fixtureValue(receiver).id)).toBe(false);

    await game.execute({
      type: "declare-action",
      playerId: fixtureValue(charger).id,
      action: "move",
    });
    const from = fixtureValue(fixtureValue(charger).gridPosition);
    const path = [1, 2, 3].map((dx) => ({ x: from.x + dx, y: from.y }));
    const moved = await game.execute({
      type: "move",
      playerId: fixtureValue(charger).id,
      path,
    });
    expect(moved.ok).toBe(true);
    expect(
      fixtureValue(gs.getPlayerById(fixtureValue(charger).id)).gridPosition
    ).toEqual(path[2]);
    await game.execute({
      type: "end-activation",
      playerId: fixtureValue(charger).id,
    });

    expect(gs.getKickoffEventStep()).toBeNull();
    expect(gs.getPhase()).toBe(GamePhase.PLAY);
    expect(gs.getState().turn.teamId).toBe(game.ctx.teams[1].id);
    expect(gs.canActivate(fixtureValue(receiver).id)).toBe(true);
    expect(gs.canActivate(fixtureValue(charger).id)).toBe(false);
  });

  it("getKickoffEventStep() returns a fresh reference after each mutation (regression: frozen x/x counter)", async () => {
    const found = await findEveryEvent();
    const { game } = fixtureValue(found.get(KickoffEvent.QUICK_SNAP));
    const beforeSelect = fixtureValue(game.ctx.gameService.getKickoffEventStep());
    expect(beforeSelect.selectedPlayerIds).toEqual([]);

    const owningTeam = fixtureValue(
      game.ctx.teams.find((team) => team.id === beforeSelect.teamId)
    );
    const player = fixtureValue(
      owningTeam.players.find((candidate) => strictlyInside(candidate))
    );

    const selectResponse = await game.execute({
      type: "kickoff-select-player",
      playerId: player.id,
    });
    expect(selectResponse.ok).toBe(true);

    expect(
      game.ctx.gameService.getKickoffEventStep()?.selectedPlayerIds
    ).toEqual([player.id]);
    expect(beforeSelect.selectedPlayerIds).toEqual([]);

    await game.execute({ type: "kickoff-skip" });
  });

  it("lets a Frenzy player finish a Charge Blitz: follow-up, then the second Block", async () => {
    const { game } = await kick(FRENZY_CHARGE_SEED);
    const attacker = game.ctx.teams[0].players[0];
    const defender = game.ctx.teams[1].players[0];
    fixtureValue(attacker).skills = [
      ...fixtureValue(attacker).skills,
      getSkill(SkillType.FRENZY),
    ];
    await game.execute({
      type: "kickoff-select-player",
      playerId: fixtureValue(attacker).id,
    });
    await game.execute({ type: "kickoff-confirm" });

    fixtureValue(attacker).gridPosition = { x: 9, y: 5 };
    fixtureValue(defender).gridPosition = { x: 10, y: 5 };
    await game.execute({
      type: "declare-action",
      playerId: fixtureValue(attacker).id,
      action: "blitz",
    });
    const rolled = await game.execute({
      type: "block",
      attackerId: fixtureValue(attacker).id,
      defenderId: fixtureValue(defender).id,
    });
    const push = blockDiceOptions(rolled.pendingDecision).findIndex(
      (option) => option.type === "push"
    );
    expect(push).toBe(0);
    await game.execute({ type: "choose-block-result", index: push });
    const pushed = await game.execute({
      type: "choose-push-direction",
      x: 11,
      y: 5,
    });
    expect(game.snapshot().phase).toBe(GamePhase.KICKOFF);
    expect(fixtureValue(attacker).gridPosition).toEqual({ x: 10, y: 5 });
    expect(pushed.pendingDecision?.type).toBe("block-dice");
  });
});
