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

export function practice(run: Career, two: ActTwo, { lead, turns }: { lead: ClubPlayer; turns: number }) {
  const mates = two.club.filter(p => p.out === 0 && p.id !== lead.id).sort(byCaptain).slice(0, 2);
  const teams = [clubTeam(run, { club: [lead, ...mates] }), regularsTeam()] as const;
  return scrimmage(run.club, teams, turns);
}

export function prepareTryout(run: Career, two: ActTwo, id: string) {
  const trialist = candidate(two, id, run.origin);
  if (!trialist) return;
  return { drive: practice(run, two, { lead: trialist, turns: tryoutTurns }), task: "Tryout · " + trialist.name + " has the ball. Two turns to score." };
}
