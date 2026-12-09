import {
  COMPUTER_TEAM_CATALOGUE,
  type ComputerTeamTemplate,
} from "../data/computerTeamCatalogue";
import { getRosterByRosterName } from "../data/RosterTemplates";
import { createPlayer } from "../types/Player";
import {
  addPlayerToTeam,
  calculateTeamValue,
  createTeam,
  lockAdvancementMode,
  type Team,
  type TeamAdvancementMode,
  type TeamRoster,
} from "../types/Team";
import { validateRosterLegality } from "../game/rules/rosterLegality";
import { validateInsignificant } from "../game/rules/insignificant";
import { chooseFirstLinemanAsVeteran } from "../game/rules/veteran";
import { purchase } from "../game/rules/teamPricing";
import { draftRulesFor } from "../game/rules/draftRules";
import { DEFAULT_GAME_TYPE, type GameType } from "../game/variants/gameTypes";
import {
  DEFAULT_SEVENS_RULESET,
  type SevensRuleset,
} from "../game/rules/sevensRuleset";
import {
  MATCHED_PLAY_ELITE_LIMIT,
  allocateMatchedPlaySkill,
  matchedPlaySkillStatus,
} from "../game/progression/advancementModes";
import { ELITE_SKILLS, eligibleSkills } from "../game/progression/progression";
import {
  isRightStuffEligible,
  teamMateModes,
} from "../game/rules/throwTeammate";
import type { Player } from "../types/Player";
import { type SkillCategory, SkillType } from "../types/Skills";

export const COMPUTER_COACH = "Computer";

interface TemplateOptions {
  advancementMode?: TeamAdvancementMode;
  ruleset?: SevensRuleset;
  gameType?: GameType;
}

function buyRerolls(team: Team, template: ComputerTeamTemplate): void {
  for (let index = 0; index < template.rerolls; index++)
    purchase(team, { type: "reroll" });
  if (team.gameType === undefined) return;
  while (purchase(team, { type: "reroll" }).amount != null);
}

const THROWN_ONLY_SKILLS: ReadonlySet<SkillType> = new Set([
  SkillType.LETHAL_FLIGHT,
]);

const canBeThrown = (team: Team, player: Player): boolean =>
  isRightStuffEligible(player) &&
  team.players.some((mate) => teamMateModes(mate).length > 0);

export function skillsInPickOrder(
  team: Team,
  player: Player,
  categories: readonly SkillCategory[]
): SkillType[] {
  const skills = eligibleSkills(player, categories);
  if (!canBeThrown(team, player)) return skills;
  return [
    ...skills.filter((skill) => THROWN_ONLY_SKILLS.has(skill)),
    ...skills.filter((skill) => !THROWN_ONLY_SKILLS.has(skill)),
  ];
}

function firstAllowedPrimary(
  team: Team,
  roster: TeamRoster,
  player: Player
): SkillType | undefined {
  const elitesFull =
    matchedPlaySkillStatus(team, roster).eliteCount >=
    MATCHED_PLAY_ELITE_LIMIT;
  return skillsInPickOrder(team, player, player.primary ?? []).find(
    (skill) => !elitesFull || !ELITE_SKILLS.has(skill)
  );
}

function spendMatchedPlayPoints(team: Team, roster: TeamRoster): void {
  for (const player of team.players) {
    if (matchedPlaySkillStatus(team, roster).remaining < 1) return;
    const skill = firstAllowedPrimary(team, roster, player);
    if (skill) allocateMatchedPlaySkill(team, roster, player, skill, "primary");
  }
}

function buildTemplate(
  template: ComputerTeamTemplate,
  options: TemplateOptions
): Team {
  const roster = getRosterByRosterName(template.rosterName);
  const team = createTeam(
    template.name,
    template.rosterName,
    { ...template.colors },
    roster.rerollCost,
    draftRulesFor(options.gameType ?? DEFAULT_GAME_TYPE).budget,
    options.advancementMode
  );
  if (options.gameType !== undefined && options.gameType !== DEFAULT_GAME_TYPE)
    team.gameType = options.gameType;
  team.computerCoached = true;
  team.computerTemplateId = template.id;
  team.coachName = COMPUTER_COACH;
  team.draftRuleset = options.ruleset ?? DEFAULT_SEVENS_RULESET;
  for (const [position, count] of template.players) {
    const playerTemplate = roster.playerTemplates.find(
      (player) => player.positionName === position
    );
    if (!playerTemplate)
      throw new Error(`Unknown ${template.rosterName} position: ${position}.`);
    for (let index = 0; index < count; index++) {
      const player = createPlayer(
        structuredClone(playerTemplate),
        team.id,
        team.players.length + 1
      );
      if (!addPlayerToTeam(team, player))
        throw new Error(`${template.name} cannot afford its starting players.`);
    }
  }
  buyRerolls(team, template);
  chooseFirstLinemanAsVeteran(team);
  if (options.advancementMode === "matched-play")
    spendMatchedPlayPoints(team, roster);
  lockAdvancementMode(team);
  team.teamValue = calculateTeamValue(team);
  return team;
}

function draftIssues(team: Team): string[] {
  return [
    ...validateRosterLegality(team, getRosterByRosterName(team.rosterName)).map(
      (issue) => issue.detail
    ),
    validateInsignificant(team.players, team.draftRuleset),
  ].filter((issue): issue is string => issue !== null);
}

export function getComputerTeamTemplates(
  options: Omit<TemplateOptions, "advancementMode"> = {}
): readonly ComputerTeamTemplate[] {
  return COMPUTER_TEAM_CATALOGUE.filter((template) => {
    try {
      const team = buildTemplate(template, options);
      return draftIssues(team).length === 0;
    } catch {
      return false;
    }
  });
}

export function createComputerTeamFromTemplate(
  templateId: string,
  options: TemplateOptions = {}
): Team {
  const template = COMPUTER_TEAM_CATALOGUE.find(
    (candidate) => candidate.id === templateId
  );
  if (!template) throw new Error("Unknown computer team template.");
  const team = buildTemplate(template, options);
  const issues = draftIssues(team);
  if (issues.length > 0)
    throw new Error(`${template.name} is not legal: ${issues.join(" ")}`);
  return team;
}
