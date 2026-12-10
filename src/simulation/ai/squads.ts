import { knockoutRecoveryTarget } from "../../game/rules/injuryTables";
import { activeRules } from "../../game/variants/activeMatch";
import { type Player, PlayerStatus } from "../../types/Player";
import { type Team, playerValue } from "../../types/Team";
import { d6 } from "./chance";

const WORTH_UNIT = 100_000;

export interface Squad {
  standing: number;
  down: number;
  knockedOut: number;
  hurt: number;
  short: number;
}

interface Tally {
  squad: Squad;
  fit: number;
}

function comesBack(serious: boolean): number {
  return d6(knockoutRecoveryTarget(activeRules().injuryTables.short, serious));
}

function count(tally: Tally, player: Player, serious: readonly string[]): void {
  const worth = playerValue(player) / WORTH_UNIT;
  const { squad } = tally;
  switch (player.status) {
    case PlayerStatus.ACTIVE: {
      if (player.gridPosition) squad.standing += worth;
      tally.fit += 1;
      return;
    }
    case PlayerStatus.PRONE:
    case PlayerStatus.STUNNED: {
      squad.down += worth;
      tally.fit += 1;
      return;
    }
    case PlayerStatus.RESERVE: {
      tally.fit += 1;
      return;
    }
    case PlayerStatus.KO: {
      squad.knockedOut += worth;
      tally.fit += comesBack(serious.includes(player.id));
      return;
    }
    case PlayerStatus.INJURED:
    case PlayerStatus.DEAD:
    case PlayerStatus.REMOVED: {
      squad.hurt += worth;
      return;
    }
  }
}

export function squadOf(team: Team, serious: readonly string[]): Squad {
  const tally: Tally = {
    squad: { standing: 0, down: 0, knockedOut: 0, hurt: 0, short: 0 },
    fit: 0,
  };
  for (const player of team.players) count(tally, player, serious);
  tally.squad.short = Math.max(0, activeRules().setup.maxOnPitch - tally.fit);
  return tally.squad;
}
