import type { GameEventMap } from "../../../services/EventBus";
import type { GameEventNames } from "../../../types/events";
import { GamePhase } from "../../../types/GameState";
import { ServiceContainer } from "../../../services/ServiceContainer";
import { InjuryResult } from "../../../game/controllers/InjuryController";
export type Throw = GameEventMap[typeof GameEventNames.UI_DiceThrow];

type ArmourOutcome = GameEventMap[typeof GameEventNames.ArmorRolled];

type InjuryOutcome = GameEventMap[typeof GameEventNames.InjuryRolled];

type RollOutcome =
  | ({ kind: "armour"; playerName: string } & ArmourOutcome)
  | ({ kind: "injury"; playerName: string } & InjuryOutcome);

export interface RollBannerText {
  headline: string;
  subtitle: string;
  dice?: string;
  result: boolean;
}

function readRoll(
  rollType: string
): { kind: RollOutcome["kind"]; playerName: string } | null {
  if (rollType === "Armor Check") return { kind: "armour", playerName: "" };
  const armour = /^(?:Foul )?Armour Roll \((.+)\)$/.exec(rollType);
  if (armour?.[1]) return { kind: "armour", playerName: armour[1] };
  const injury = /^(?:Injury Roll|Injury by the Crowd) \((.+)\)$/.exec(
    rollType
  );
  if (injury?.[1]) return { kind: "injury", playerName: injury[1] };
  return null;
}

const INJURY_HEADLINE: Record<InjuryResult, string> = {
  [InjuryResult.STUNNED]: "Stunned",
  [InjuryResult.KO]: "Knocked Out",
  [InjuryResult.BADLY_HURT]: "Casualty",
  [InjuryResult.SERIOUSLY_HURT]: "Casualty",
  [InjuryResult.DEAD]: "Casualty",
};

type ThrowOutcome = RollOutcome | "superseded" | undefined;

function rollBannerText(
  roll: Tracked,
  stage: "thrown" | "landed",
  diceTotal: number | undefined
): RollBannerText {
  const { outcome } = roll;
  const name = rollPlayerName(roll.playerName, outcome);
  if (stage === "thrown" || !outcome || outcome === "superseded") {
    return {
      headline: roll.kind === "armour" ? "Armour Roll" : "Injury Roll",
      subtitle: [name, pendingDetail(stage, outcome)].filter(Boolean).join(" · "),
      result: false,
    };
  }
  return outcome.kind === "armour"
    ? armourText(name, outcome, diceTotal)
    : injuryText(name, outcome);
}

function pendingDetail(stage: "thrown" | "landed", outcome: ThrowOutcome): string {
  if (outcome === "superseded") return stage === "landed" ? "re-rolled" : "";
  return outcome?.kind === "armour" ? `AV ${String(outcome.armor)}+` : "";
}

function armourText(
  name: string,
  armour: ArmourOutcome,
  diceTotal: number | undefined
): RollBannerText {
  const against = `AV ${String(armour.armor)}+`;
  const modifier = diceTotal === undefined ? 0 : armour.roll - diceTotal;
  const adjustment = modifier === 0
    ? ""
    : `${modifier > 0 ? "+" : ""}${String(modifier)} modifier · `;
  return {
    headline: armour.broken ? "Armour Broken" : "Armour Holds",
    subtitle: `${name} · ${adjustment}${String(armour.roll)} against ${against}${armour.broken ? ", injury roll next" : ""}`,
    result: true,
  };
}

function injuryText(name: string, injury: InjuryOutcome): RollBannerText {
  if (injury.casualtyRoll) return { headline: "Casualty", subtitle: name, result: true };
  const headline =
    injury.stunnedToReserves && injury.result === InjuryResult.STUNNED
      ? "Into the Reserves"
      : INJURY_HEADLINE[injury.result];
  return {
    headline,
    subtitle: headline === "Casualty" ? `${name} · ${injury.result}` : name,
    result: true,
  };
}

interface Tracked {
  seq: number;
  kind: RollOutcome["kind"];

  playerName: string;
  rollType: string;
  teamId?: string;
  outcome: ThrowOutcome;
}

class RollBook {
  private throws: Tracked[] = [];

  queued(seq: number, rollType: string, teamId?: string): void {
    const roll = readRoll(rollType);
    if (roll)
      this.throws.push({
        seq,
        ...roll,
        rollType,
        ...(teamId !== undefined && { teamId: teamId }),
        outcome: undefined,
      });
  }

  decided(outcome: RollOutcome): void {
    const teamId = outcome.diceTeamId;
    const open = this.throws.filter(
      (t) =>
        t.outcome === undefined &&
        t.kind === outcome.kind &&
        t.rollType === outcome.rollType &&
        (!t.teamId || !teamId || t.teamId === teamId)
    );
    const latest = open.pop();
    if (!latest) return;
    latest.outcome = outcome;
    for (const t of open) (t.outcome = "superseded");
  }

  text({ seq, stage, faces }: Throw): RollBannerText | null {
    if (stage !== "thrown" && stage !== "landed") return null;
    const tracked = this.throws.find((t) => t.seq === seq);
    if (!tracked) return null;
    const total = faces?.length === 2
      ? faces.reduce((sum, value) => sum + value, 0)
      : undefined;
    const text = rollBannerText(tracked, stage, total);
    if (!text.result || !faces || total === undefined) return text;
    return { ...text, dice: `${faces.join(" + ")} = ${String(total)}` };
  }

  forget(seq: number): void {
    this.throws = this.throws.filter((t) => t.seq !== seq);
  }

  clear(): void {
    this.throws = [];
  }
}

function playerOf(playerId: string): { playerName: string } | undefined {
  if (!ServiceContainer.isInitialized()) return undefined;
  return ServiceContainer.getInstance().gameService.getPlayerById(playerId);
}
export class RollPresentation {
  private book = new RollBook();
  private showing: Throw | null = null;
  private held: RollBannerText | null = null;
  private momentOn = false;
  private readonly setBanner: (banner: RollBannerText | null) => void;
  constructor(setBanner: (banner: RollBannerText | null) => void) {
    this.setBanner = setBanner;
  }

  private show = (text: RollBannerText | null) => {
    this.held = text;
    if (!this.momentOn) this.setBanner(text);
  };

  private decided = (outcome: RollOutcome) => {
    this.book.decided(outcome);
    const current = this.showing;
    const text = current && this.book.text(current);
    if (text) this.show(text);
  };

  onArmour = (data: ArmourOutcome) => {
    const player = playerOf(data.playerId);
    if (player)
      this.decided({ kind: "armour", playerName: player.playerName, ...data });
  };

  onInjury = (data: InjuryOutcome) => {
    const player = playerOf(data.playerId);
    if (player)
      this.decided({ kind: "injury", playerName: player.playerName, ...data });
  };

  onThrow = (data: Throw) => {
    switch (data.stage) {
      case "queued":
        this.book.queued(data.seq, data.rollType, data.teamId);
        return;
      case "dropped":
      case "done":
        this.book.forget(data.seq);
        if (this.showing?.seq === data.seq) {
          this.showing = null;
          this.show(null);
        }
        return;
      case "thrown":
      case "landed": {
        const text = this.book.text(data);
        if (!text) return;
        this.showing = data;
        this.show(text);
        return;
      }
      default: {
        const unreachable: never = data.stage;
        return unreachable;
      }
    }
  };

  onMoment = (moment: GameEventMap[typeof GameEventNames.UI_PresentMoment]) => {
    this.momentOn = !!moment && moment.kind !== "turnover";
    this.setBanner(this.momentOn ? null : this.held);
  };

  onPhase = ({ phase }: GameEventMap[typeof GameEventNames.PhaseChanged]) => {
    if (phase !== GamePhase.SETUP) return;
    this.book.clear();
    this.showing = null;
    this.show(null);
  };
}

function rollPlayerName(name: string, outcome: ThrowOutcome): string {
  if (name) return name;
  return outcome && outcome !== "superseded" ? outcome.playerName : "";
}
