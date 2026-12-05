import { readFileSync } from "node:fs";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { parseJson } from "../../src/boundary/json";
import { matchSaveSchema } from "../../src/boundary/schemas/MatchSave";
import { HeadlessGame } from "../../src/headless/HeadlessGame";
import { enumerateDecision } from "../../src/simulation/candidates";
import { createPlannerCoach } from "../../src/simulation/ai/planner";
import { createCoachRng } from "../../src/simulation/rng";
import { fixtureValue } from "../../src/testing/fixtureValue";

async function firstChoice(board: string) {
  const save = parseJson(
    gunzipSync(readFileSync(path.join(__dirname, `../fixtures/${board}.save.json.gz`))).toString(),
    matchSaveSchema
  );
  const game = new HeadlessGame({ matchSave: save });
  const point = await enumerateDecision(game, null);
  const coach = createPlannerCoach();
  const { index, note } = await coach.choose({ game, snapshot: game.snapshot(), point, rng: createCoachRng(1) });
  const command = fixtureValue(point.candidates[index]).commands[0];
  const { intent, player } = fixtureValue(coach.memory.get(game)?.activation);
  const target = "target" in intent ? intent.target.gridPosition : null;
  return {
    declared: command.type === "declare-action" ? `${command.playerId} ${command.action}: ${note ?? ""}` : command.type,
    from: player.gridPosition,
    to: target ?? ("route" in intent ? intent.route?.to : null),
  };
}

describe("a turn counts its one blitz once", () => {
  it("blitzes the Gnome carrier with a Saurus before the Skinks move, though every Lizardman could blitz him", async () => {
    expect(await firstChoice("blitz-lizardmen-gnome")).toEqual({
      declared: "team2-player-2 blitz: blitzes",
      from: { x: 13, y: 3 },
      to: { x: 10, y: 2 },
    });
  });

  it("marks the Necromantic carrier first when a Gnome blitz on him gains less", async () => {
    expect(await firstChoice("mark-gnome-necromantic")).toEqual({
      declared: "team2-player-3 move: moves to mark",
      from: { x: 13, y: 5 },
      to: { x: 16, y: 7 },
    });
  });

  it("blitzes the Skaven carrier with the Wardancer before a lineman marks him", async () => {
    expect(await firstChoice("blitz-wood-elf-skaven")).toEqual({
      declared: "team1-player-1 blitz: blitzes",
      from: { x: 4, y: 2 },
      to: { x: 6, y: 1 },
    });
  });

  it("marks the Nurgle carrier first when the Dwarf blitzes on him gain less", async () => {
    expect(await firstChoice("mark-dwarf-nurgle")).toEqual({
      declared: "team2-player-2 move: moves to mark",
      from: { x: 10, y: 1 },
      to: { x: 10, y: 2 },
    });
  });
});
