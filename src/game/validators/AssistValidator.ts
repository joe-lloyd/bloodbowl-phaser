import {
  type Player,
  hasTackleZone as tackleZone,
  hasCondition,
  PlayerCondition,
} from "../../types/Player";
import { type CountAssistContext } from "../skills/SkillRule";
import { foldCountAssists } from "../skills";

type AssistAction = "block" | "foul";

export interface AssistQuestion {
  assister: Player;
  opponent: Player;
  involved: readonly string[];
  allPlayers: readonly Player[];
  action: AssistAction;
  activeTeamId: string | null;
}

function adjacent(p1: Player, p2: Player): boolean {
  if (!p1.gridPosition || !p2.gridPosition) return false;
  const dx = Math.abs(p1.gridPosition.x - p2.gridPosition.x);
  const dy = Math.abs(p1.gridPosition.y - p2.gridPosition.y);
  return dx <= 1 && dy <= 1 && !(dx === 0 && dy === 0);
}

type AssistTriggers = CountAssistContext["triggers"];

interface AssistVerdict {
  lends: boolean;
  triggers: AssistTriggers;
}

const NO_ASSIST: AssistVerdict = { lends: false, triggers: [] };

const assistVerdict = (question: AssistQuestion): AssistVerdict =>
  adjacent(question.assister, question.opponent)
    ? besideVerdict(question)
    : NO_ASSIST;

function besideVerdict(question: AssistQuestion): AssistVerdict {
  const { assister, opponent, involved, allPlayers, action, activeTeamId } =
    question;
  if (!tackleZone(assister)) return NO_ASSIST;
  if (hasCondition(assister, PlayerCondition.EYE_GOUGED)) return NO_ASSIST;

  const markers = allPlayers.filter(
    (enemy) =>
      enemy.teamId !== assister.teamId &&
      !involved.includes(enemy.id) &&
      tackleZone(enemy) &&
      adjacent(assister, enemy)
  );
  const ctx: CountAssistContext = {
    assister,
    opponent,
    action,
    activeTeamId,
    markers,
    negated: markers.length > 0,
    triggers: [],
  };
  foldCountAssists(ctx, [assister, ...markers]);
  return { lends: !ctx.negated, triggers: ctx.triggers };
}

export function lendsAssist(question: AssistQuestion): boolean {
  return assistVerdict(question).lends;
}

export const lendsAssistBeside = (question: AssistQuestion): boolean =>
  besideVerdict(question).lends;

interface AssistSide {
  subject: Player;
  opponent: Player;
  allPlayers: readonly Player[];
  action: AssistAction;
  activeTeamId: string | null;
}

function sideVerdicts(
  side: AssistSide
): { teammate: Player; verdict: AssistVerdict }[] {
  const { subject, opponent, allPlayers, action, activeTeamId } = side;
  return allPlayers
    .filter(
      (teammate) =>
        teammate.teamId === subject.teamId &&
        teammate.id !== subject.id &&
        adjacent(teammate, opponent)
    )
    .map((teammate) => ({
      teammate,
      verdict: assistVerdict({
        assister: teammate,
        opponent,
        involved: [opponent.id],
        allPlayers,
        action,
        activeTeamId,
      }),
    }));
}

export interface AssistContact {
  attacker: Player;
  defender: Player;
  allPlayers: readonly Player[];
  action: AssistAction;
  activeTeamId: string | null;
}

export function contactAssistTriggers(contact: AssistContact): AssistTriggers {
  const { attacker, defender, ...rest } = contact;
  return [
    ...sideVerdicts({ subject: attacker, opponent: defender, ...rest }),
    ...sideVerdicts({ subject: defender, opponent: attacker, ...rest }),
  ].flatMap(({ verdict }) => verdict.triggers);
}

export abstract class AssistValidator {
  public getValidAssists({
    subject,
    opponent,
    allPlayers,
    action = "block",
    activeTeamId = null,
  }: {
    subject: Player;
    opponent: Player;
    allPlayers: Player[];
    action?: AssistAction | undefined;
    activeTeamId?: string | null | undefined;
  }): Player[] {
    return sideVerdicts({ subject, opponent, allPlayers, action, activeTeamId })
      .filter(({ verdict }) => verdict.lends)
      .map(({ teammate }) => teammate);
  }
}
