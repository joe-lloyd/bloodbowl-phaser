import type { Player } from "../../../types/Player";

export function rosterLabel(player: Player) {
  const base = player.playerName.replace(/ #\d+$/, "");
  const name = base === player.positionName ? base : player.playerName;
  return { name, numbered: `#${String(player.number)} ${name}` };
}
