import type { Career } from "../../../boundary/career";
import type { ActTwo, ClubPlayer } from "../../../boundary/careerActTwo";
import { createPlayer } from "../../../types/Player";
import { createTeam, RosterName as R } from "../../../types/Team";
import { scrimmage } from "../drives";
import { recruit } from "../squad";
import { candidate } from "./signing";
import { clubTeam } from "./teams";

const tryoutTurns = 2;
const regulars = ["Chalk", "Grit", "Flint"];

function regularsTeam() {
  const team = createTeam("Penny regulars", R.HUMAN, { primary: 0x5a_3b_24, secondary: 0xe8_d5_a8 }, 0);
  team.players = regulars.map((name, i) => {
    const player = createPlayer(structuredClone(recruit(R.HUMAN)), team.id, i + 1, name);
    player.artRoster = R.HUMAN;
    return player;
  });
  return team;
}

function byCaptain(a: ClubPlayer, b: ClubPlayer) {
  return Number(b.cast === "ash") - Number(a.cast === "ash") || a.number - b.number;
}

export function prepareTryout(run: Career, two: ActTwo, id: string) {
  const trialist = candidate(two, id, run.origin);
  if (!trialist) return;
  const mates = two.club.filter(p => p.out === 0).sort(byCaptain).slice(0, 2);
  const teams = [clubTeam(run, { club: [trialist, ...mates] }), regularsTeam()] as const;
  return { drive: scrimmage(run.club, teams, tryoutTurns), task: "Tryout · " + trialist.name + " has the ball. Two turns to score." };
}
