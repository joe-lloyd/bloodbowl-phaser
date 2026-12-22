import type { Career } from "../../../boundary/career";
import type { ActTwo, ClubPlayer } from "../../../boundary/careerActTwo";
import { createPlayer } from "../../../types/Player";
import { createTeam, RosterName as R, type Team } from "../../../types/Team";
import { scrimmage } from "../drives";
import { recruit } from "../squad";
import { clubTeam } from "./teams";

interface Side {
  name: string;
  roster: R;
  players: readonly string[];
  colours: Team["colors"];
}

export function side({ name, roster, players, colours }: Side) {
  const team = createTeam(name, roster, colours, 0);
  team.players = players.map((player, i) => {
    const signed = createPlayer(structuredClone(recruit(roster)), team.id, i + 1, player);
    signed.artRoster = roster;
    return signed;
  });
  return team;
}

function regulars() {
  return side({ name: "Penny regulars", roster: R.HUMAN, players: ["Chalk", "Grit", "Flint"], colours: { primary: 0x5a_3b_24, secondary: 0xe8_d5_a8 } });
}

function byCaptain(a: ClubPlayer, b: ClubPlayer) {
  return Number(b.cast === "ash") - Number(a.cast === "ash") || a.number - b.number;
}

interface Session {
  lead: ClubPlayer;
  turns: number;
  mates?: number;
  rivals?: Team;
  ground?: "stadium" | "street";
}

export function practice(run: Career, two: ActTwo, { lead, turns, mates = 2, rivals = regulars(), ground = "stadium" }: Session) {
  const others = two.club.filter(p => p.out === 0 && p.id !== lead.id).sort(byCaptain).slice(0, mates);
  return scrimmage(run.club, [clubTeam(run, { club: [lead, ...others] }), rivals], { turns, ground });
}
