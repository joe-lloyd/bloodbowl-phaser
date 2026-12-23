import type { Career } from "../../../boundary/career";
import type { ActTwo, ClubPlayer } from "../../../boundary/careerActTwo";
import { createComputerTeamFromTemplate } from "../../../competition/computerTeamTemplates";
import { getRosterByRosterName } from "../../../data/RosterTemplates";
import type { GameType } from "../../../game/variants/gameTypes";
import { createPlayer, type Player } from "../../../types/Player";
import { getSkill, SkillType } from "../../../types/Skills";
import { createTeam, RosterName as R, type Team } from "../../../types/Team";
import { castArt } from "../castArt";
import { lowWardKit } from "../kits";
import { recruit } from "../squad";
import { recruitLook } from "./signing";
import { clubRerolls } from "./ledger";
import { kitPlayer } from "./kit";
import { available, onDays } from "./quirks";
import { standIns } from "./standIns";
import { crown, hash, inkEaters, lamplighters, vennsSeven, type Ground, type LeagueFixture } from "./league";

export const gameTypes: Record<Ground, GameType> = { stadium: "sevens", beach: "beach-bowl", street: "street-bowl", "gutter-sewer": "gutter-bowl" };

function advancements(player: ClubPlayer): NonNullable<Player["advancements"]> {
  const earned = player.skills.slice(Math.max(0, player.skills.length - player.advancements));
  return Array.from({ length: player.advancements }, (_, i) => ({
    id: "adv-" + String(i + 1), type: "primary-skill", name: earned[i] ?? "Advancement", sppCost: 0, valueIncrease: 0,
  }));
}

function suitUp(team: Team, member: ClubPlayer): Player {
  const player = createPlayer(structuredClone(recruit(member.roster, member.position)), team.id, member.number, member.name);
  player.artRoster = member.roster;
  player.spp = member.spp;
  player.skills.push(...member.skills.map(skill => getSkill(skill)));
  player.advancements = advancements(member);
  player.level = Math.min(6, member.advancements);
  const look = member.cast === "ash" || member.cast === "tam" ? { body: "f" } : recruitLook(member);
  if (look) player.appearance = look;
  Object.assign(player, member.cast && castArt[member.cast]);
  return player;
}

export function fielded(member: ClubPlayer): Player {
  return suitUp(createTeam(member.name, member.roster, lowWardKit, 0), member);
}

type ClubState = Pick<ActTwo, "step" | "at" | "club" | "crowns" | "supporters" | "fixtures" | "deck">;

export function clubTeamId({ name, club }: Pick<Career, "name" | "club">, two: ClubState) {
  const squad = two.club.map(p => [p.id, p.number, p.spp, p.out, p.advancements, p.skills]);
  const results = two.fixtures?.map(f => [f.us, f.them]) ?? [];
  return "career-" + hash(JSON.stringify([name, club, two.at ?? two.step, two.crowns, two.supporters, results, squad, two.deck.order])).toString(36);
}

export function clubTeam(run: Pick<Career, "club" | "crew">, two: Pick<ActTwo, "club" | "seized">, id?: string): Team {
  const team = createTeam(run.club, run.crew, lowWardKit, getRosterByRosterName(run.crew).rerollCost, 0, "advanced-league");
  team.id = id ?? team.id;
  team.rerolls = two.seized ? 0 : clubRerolls;
  if (two.seized) team.rerollsBarred = true;
  team.players = two.club.filter(member => onDays(member)).map(member => suitUp(team, member));
  return team;
}

const firstStandInShirt = 17;

export function fixtureTeam(run: Pick<Career, "name" | "club" | "crew">, two: ActTwo, rivals?: LeagueFixture["club"]): Team {
  const team = clubTeam(run, { ...two, club: available(two) }, clubTeamId(run, two));
  for (const [i, name] of standIns(two).entries()) {
    const player = createPlayer(structuredClone(recruit(run.crew)), team.id, firstStandInShirt + i, name);
    player.artRoster = run.crew;
    player.playerKind = "journeyman";
    player.skills = [...player.skills.filter(skill => skill.type !== SkillType.LONER), getSkill(SkillType.LONER, "4+")];
    team.players.push(player);
  }
  if (two.flags.walter === "us" && rivals === lamplighters) signWalter(team, walterOurs);
  return team;
}

const [walterOurs, walterTheirs, visitingWinger] = [26, 25, 27];

function signWalter(team: Team, number: number) {
  const walter = createPlayer(structuredClone(recruit(R.OGRE, "Ogre Blocker")), team.id, number, "Big Walter");
  walter.artRoster = R.OGRE;
  walter.playerKind = "star";
  walter.skills.push(getSkill(SkillType.BLOCK), getSkill(SkillType.GUARD));
  team.players.push(walter);
}

function signPoached(team: Team, { lost }: Pick<ActTwo, "lost">) {
  for (const { cause, player } of lost) {
    if (cause === "poached" && player) team.players.push(suitUp(team, { ...player, number: team.players.length + 1 }));
  }
}

function kitsClub({ act, flags }: Pick<ActTwo, "act" | "flags">) {
  if (flags.kit !== "sent") return;
  if (act === 3) return inkEaters;
  return act === 4 ? crown : undefined;
}

const shieldSide = [
  { id: "cast:sid", name: "Sid Noon", number: 23 }, { id: "cast:venn", name: "Coach Venn", number: 12 },
].map((signed): ClubPlayer => ({ ...signed, roster: R.HUMAN, position: recruit(R.HUMAN).positionName, spp: 0, advancements: 0, skills: [], promoted: false, out: 0 }));

function walkedOut(team: Team) {
  const linemen = new Set(team.players.filter(player => player.positionName === recruit(R.HUMAN).positionName).slice(0, shieldSide.length));
  team.players = [...team.players.filter(player => !linemen.has(player)), ...shieldSide.map(player => suitUp(team, player))];
}

export function opponentTeam({ club, ground }: LeagueFixture, two: Pick<ActTwo, "act" | "lost" | "flags">): Team {
  const team = createComputerTeamFromTemplate(club.template, { advancementMode: "advanced-league", gameType: gameTypes[ground] });
  team.name = club.name;
  if (club === vennsSeven) walkedOut(team);
  if (club === kitsClub(two)) team.players.push(suitUp(team, { ...kitPlayer, number: visitingWinger }));
  if (club === lamplighters) {
    if (two.flags.walter !== "us") signWalter(team, walterTheirs);
    signPoached(team, two);
  }
  return team;
}
