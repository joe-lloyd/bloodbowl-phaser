import type { Career } from "../../../boundary/career";
import type { ActTwo, ClubPlayer } from "../../../boundary/careerActTwo";
import { createPlayer } from "../../../types/Player";
import { createTeam, RosterName as R, type Team } from "../../../types/Team";
import { scrimmage } from "../drives";
import { entry, recruit } from "../squad";
import { onDays } from "./quirks";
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

type Cast = ClubPlayer["cast"];

export function pair(club: ActTwo["club"], firsts: readonly Cast[], seconds: readonly Cast[]) {
  const fit = club.filter(player => onDays(player));
  const pick = (keys: readonly Cast[], from: ClubPlayer[]) => keys.map(cast => from.find(player => player.cast === cast)).find(player => player !== undefined) ?? from[0];
  const first = pick(firsts, fit) ?? entry(club, 0);
  return [first, pick(seconds, fit.filter(player => player !== first)) ?? first] as const;
}

const locals = ["Mrs Dray", "Dray", "Young Dray", "Mrs Oakum"].map((name, i): ClubPlayer => ({
  id: "local:" + String(i), name, number: 13 + i, roster: R.HUMAN, position: recruit(R.HUMAN).positionName, spp: 0, advancements: 0, skills: [], promoted: false, out: 0,
}));

export function turnout(two: ActTwo): ActTwo {
  const here = two.club.filter(player => onDays(player));
  const spare = locals.filter(({ number }) => here.every(player => player.number !== number));
  return { ...two, club: [...here, ...spare.slice(0, Math.max(0, locals.length - here.length))] };
}

type Practice = Parameters<typeof scrimmage>[2];

interface Session {
  lead: ClubPlayer;
  turns: number;
  mates?: number;
  rivals?: Team;
  ground?: Practice["ground"];
  rules?: Pick<Practice, "weather" | "possession" | "hazard">;
}

export function practice(run: Career, two: ActTwo, { lead, turns, mates = 2, rivals = regulars(), ground = "stadium", rules }: Session) {
  const others = two.club.filter(p => onDays(p) && p.id !== lead.id).sort(byCaptain).slice(0, mates);
  return scrimmage(run.club, [clubTeam(run, { club: [lead, ...others] }), rivals], { turns, ground, ...rules });
}
