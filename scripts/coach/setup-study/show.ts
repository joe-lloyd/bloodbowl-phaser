import { labInventory } from "../policy-lab/teams";
import { FormationManager } from "../../../src/game/managers/FormationManager";
import { assignPlayers } from "../../../src/game/setup/deployment";
import { tuneSetup } from "../../../src/game/setup/tuneSetup";
import type { FormationPosition } from "../../../src/types/SetupTypes";
import type { Player } from "../../../src/types/Player";
import { readGameType } from "../../../src/game/variants/gameTypes";
import { gameTypeRules } from "../../../src/game/variants/gameTypeRules";
import {
  activeLayout,
  pairFrame,
  withMatchFormat,
} from "../../../src/game/variants/activeMatch";

const [type = "sevens", ...rosters] = process.argv.slice(2);
const gameType = readGameType(type);

function boardOf(
  positions: readonly FormationPosition[],
  players: readonly Player[]
): string[] {
  const { scrimmage } = pairFrame(true).arm;
  const cell = (x: number, y: number) => {
    const at = positions.find((p) => p.x === x && p.y === y);
    const player = players.find((p) => p.id === at?.playerId);
    return player ? `${String(player.stats.MA)}${String(player.stats.ST)}` : " .";
  };
  return Array.from({ length: activeLayout().rows }, (_, y) =>
    Array.from({ length: scrimmage + 1 }, (_empty, x) => cell(x, y)).join(" ")
  );
}

function draw(roster: string, kicking: boolean): void {
  const variant = labInventory(gameType).find((v) => v.team.rosterName === roster);
  if (!variant) throw new Error(`No lab team for ${roster}`);
  const { players } = variant.team;
  const frame = pairFrame(true);
  const boards = new FormationManager()
    .getBuiltInFormations(true)
    .filter((f) => f.use !== (kicking ? "receive" : "kick"))
    .map(({ name, positions: squares }) => {
      const positions = tuneSetup({
        positions: assignPlayers({ squares, players, frame, kicking }),
        players,
        frame,
        kicking,
      });
      return [name, ...boardOf(positions, players)];
    });
  console.log(`\n${roster} ${kicking ? "kicking" : "receiving"}: pace then strength, line on the right`);
  const width = 3 * (frame.arm.scrimmage + 1) + 3;
  for (let row = 0; row <= activeLayout().rows; row++)
    console.log(boards.map((board) => (board[row] ?? "").padEnd(width)).join(""));
}

withMatchFormat({ gameType, venue: gameTypeRules(gameType).venues[0] }, () => {
  for (const roster of rosters) {
    draw(roster, true);
    draw(roster, false);
  }
});
