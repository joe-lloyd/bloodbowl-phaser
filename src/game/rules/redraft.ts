import { InjuryType, type Player } from "../../types/Player";
import { type Team, calculateTeamValue, playerValue } from "../../types/Team";
import { SkillType } from "../../types/Skills";
import { addedSkillCount } from "../progression/advancementModes";
import { getRosterByRosterName } from "../../data/RosterTemplates";
import {
  APOTHECARY_COST,
  ASSISTANT_COACH_COST,
  CHEERLEADER_COST,
  MAX_ASSISTANT_COACHES,
  MAX_CHEERLEADERS,
  MAX_TEAM_REROLLS,
} from "./sevensPrices";
import { teamRerollPrice } from "./teamPricing";
import { thousands } from "./club";
import { rosterSlotsFor } from "./playerSlots";
import { type SidelineStaff, draftStaffRefusal, teamDraftRules, teamGameTypeLabel } from "./draftRules";
import { isLinemanPosition } from "./rosterLegality";

export const REDRAFT_BASE_BUDGET = 600_000;
export const REDRAFT_BONUS_PER_WIN = 10_000;
export const CLUB_REDRAFT_CAP = 800_000;
export const AGENT_FEE_PER_SEASON = 20_000;
const MAX_SQUAD = 11;

export interface RedraftChoice {
  keep: readonly string[];
  rerolls: number;
  apothecary: boolean;
  coaches: number;
  cheerleaders: number;
}

export function restAndRelaxation(team: Team, rollD6: () => number): void {
  for (const player of team.players) {
    player.injuries = player.injuries.filter(
      (injury) => injury !== InjuryType.MISS_NEXT_GAME
    );
    const before = player.advancements ?? [];
    const kept = before.filter(
      (advancement) => advancement.name !== SkillType.HATRED || rollD6() < 4
    );
    player.advancements = kept;

    for (let lost = before.length - kept.length; lost > 0; lost--) {
      const index = player.skills
        .map((skill) => skill.type)
        .lastIndexOf(SkillType.HATRED);
      player.skills.splice(index, 1);
    }
  }
}

export function redraftBudget(treasury: number, wins: number): number {
  return Math.min(
    CLUB_REDRAFT_CAP,
    REDRAFT_BASE_BUDGET + treasury + REDRAFT_BONUS_PER_WIN * wins
  );
}

const RULEBOOK_BUDGET = 1_000_000;
const RULEBOOK_BONUS = { played: 20_000, win: 20_000, draw: 10_000 } as const;

export interface SeasonResults {
  played: number;
  wins: number;
  draws: number;
}

function toThousands(gold: number): number {
  return Math.round(gold / 1000) * 1000;
}

export function leagueRedraftCap(draftBudget: number): number {
  return toThousands((draftBudget * 13) / 10);
}

export function leagueRedraftBonus(draftBudget: number, results: SeasonResults): number {
  const rulebook =
    RULEBOOK_BONUS.played * results.played +
    RULEBOOK_BONUS.win * results.wins +
    RULEBOOK_BONUS.draw * results.draws;
  return toThousands((rulebook * draftBudget) / RULEBOOK_BUDGET);
}

export function leagueRedraftBudget(
  draftBudget: number,
  treasury: number,
  results: SeasonResults
): number {
  return Math.min(
    leagueRedraftCap(draftBudget),
    draftBudget + treasury + leagueRedraftBonus(draftBudget, results)
  );
}

export function rehirePrice(player: Player): number {
  return playerValue(player) + AGENT_FEE_PER_SEASON * (player.seasons ?? 0);
}

function staffCost(team: Team, choice: RedraftChoice): number {
  return (
    choice.rerolls * teamRerollPrice(team) +
    (choice.apothecary ? APOTHECARY_COST : 0) +
    choice.coaches * ASSISTANT_COACH_COST +
    choice.cheerleaders * CHEERLEADER_COST
  );
}

export function redraftCost(team: Team, choice: RedraftChoice): number {
  const players = team.players
    .filter((player) => choice.keep.includes(player.id))
    .reduce((sum, player) => sum + rehirePrice(player), 0);
  return players + staffCost(team, choice);
}

function trophyRerolls(team: Team): number {
  return team.club?.trophy ? 1 : 0;
}

export function currentLineUp(team: Team): RedraftChoice {
  return {
    keep: team.players.map((player) => player.id),
    rerolls: Math.max(0, team.rerolls - trophyRerolls(team)),
    apothecary: team.apothecary,
    coaches: team.coaches,
    cheerleaders: team.cheerleaders,
  };
}

function countRefusal(count: number, max: number, name: string): string | undefined {
  return count < 0 || count > max
    ? `A club may have 0 to ${String(max)} ${name}.`
    : undefined;
}

function staffChoiceRefusal(team: Team, choice: RedraftChoice): string | undefined {
  const hired: [SidelineStaff, boolean][] = [
    ["apothecary", choice.apothecary],
    ["coach", choice.coaches > 0],
    ["cheerleader", choice.cheerleaders > 0],
  ];
  const draft = teamDraftRules(team);
  return hired
    .filter(([, wanted]) => wanted)
    .map(([staff]) => draftStaffRefusal(teamGameTypeLabel(team), draft, staff))
    .find((refusal) => refusal !== undefined);
}

function choiceRefusal(team: Team, choice: RedraftChoice): string | undefined {
  const counts =
    countRefusal(choice.rerolls, MAX_TEAM_REROLLS, "team re-rolls") ??
    countRefusal(choice.coaches, MAX_ASSISTANT_COACHES, "Assistant Coaches") ??
    countRefusal(choice.cheerleaders, MAX_CHEERLEADERS, "Cheerleaders");
  if (counts) return counts;
  const staff = staffChoiceRefusal(team, choice);
  if (staff) return staff;
  if (choice.apothecary && !getRosterByRosterName(team.rosterName).apothecary)
    return `${team.rosterName} teams cannot hire an Apothecary.`;
  if (choice.keep.length > rosterSlotsFor(team))
    return `${team.club ? "A club" : "A team"} may keep at most ${String(rosterSlotsFor(team))} players.`;
  return undefined;
}

export function applyRedraft(
  team: Team,
  choice: RedraftChoice,
  budget: number
): string | undefined {
  const refusal = choiceRefusal(team, choice);
  if (refusal) return refusal;
  const cost = redraftCost(team, choice);
  if (cost > budget)
    return `The redraft costs ${thousands(cost)}, more than the budget of ${thousands(budget)}.`;
  team.players = team.players.filter((player) => choice.keep.includes(player.id));
  team.rerolls = choice.rerolls + trophyRerolls(team);
  team.apothecary = choice.apothecary;
  team.coaches = choice.coaches;
  team.cheerleaders = choice.cheerleaders;
  team.treasury = budget - cost;
  team.teamValue = calculateTeamValue(team);
  return undefined;
}

function worth(player: Player): number {
  return addedSkillCount(player) * 1_000_000 + player.spp * 1000 + playerValue(player);
}

export function rookiePrice(team: Team): number {
  const templates = getRosterByRosterName(team.rosterName).playerTemplates;
  const linemen = templates.filter((template) => isLinemanPosition(template.keywords));
  return Math.min(...(linemen.length > 0 ? linemen : templates).map((template) => template.cost));
}

export function squadMinimum(team: Team): number {
  return teamDraftRules(team).minPlayers;
}

function bestPlayers(team: Team, budget: number): string[] {
  const keep: string[] = [];
  let spent = 0;
  const rookie = rookiePrice(team);
  const minimum = squadMinimum(team);
  const ranked = [...team.players].sort((a, b) => worth(b) - worth(a));
  for (const player of ranked) {
    const price = rehirePrice(player);
    const rookies = Math.max(0, minimum - keep.length - 1) * rookie;
    if (keep.length === MAX_SQUAD || spent + price + rookies > budget) continue;
    keep.push(player.id);
    spent += price;
  }
  return keep;
}

export function computerRedraftChoice(team: Team, budget: number): RedraftChoice {
  const reroll = teamRerollPrice(team);
  const paid = currentLineUp(team).rerolls;
  const withReroll = paid > 0 ? bestPlayers(team, budget - reroll) : [];
  const keep = withReroll.length > 0 ? withReroll : bestPlayers(team, budget);
  const lineUp = { ...currentLineUp(team), keep, rerolls: 0, apothecary: false, coaches: 0, cheerleaders: 0 };
  const rookies = Math.max(0, squadMinimum(team) - keep.length) * rookiePrice(team);
  let left = budget - redraftCost(team, lineUp) - rookies;
  const rerolls = Math.min(paid, Math.floor(left / reroll));
  left -= rerolls * reroll;
  const apothecary = team.apothecary && left >= APOTHECARY_COST;
  return { ...lineUp, rerolls, apothecary };
}
