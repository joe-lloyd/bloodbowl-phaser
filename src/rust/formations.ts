import { FormationManager, type FormationEntry } from "../game/managers/FormationManager";
import { canBeSetUp } from "../game/rules/setupAvailability";
import { seatOf, type Seat } from "../game/seating";
import { seatFormation } from "../game/setup/deployment";
import { fieldSavedFormation, squaresToSave } from "../game/setup/savedFormation";
import { activeLayout } from "../game/variants/activeMatch";
import type { IEventBus } from "../services/EventBus";
import type { IGameService } from "../services/interfaces/IGameService";
import { type AllEvents, GameEventNames } from "../types/events";
import type { FormationPosition, SetupFormationResult } from "../types/SetupTypes";

type Asked = AllEvents[typeof GameEventNames.UI_SetupAction];

function detailOf({ skipped, status }: SetupFormationResult): string {
  const open = status.restrictions.filter(({ satisfied }) => !satisfied);
  const told = [
    ...skipped.map(({ reason }) => reason),
    ...open.map(({ satisfiable, message }) => (satisfiable ? message : `Relaxed: ${message}`)),
  ];
  return told.length > 0 ? ` ${told.join(" ")}` : "";
}

type FormationService = Pick<IGameService, "getSeating" | "getActiveTeamId" | "getState" | "applySetupFormation">;

export class Formations {
  private readonly manager = new FormationManager();
  private readonly eventBus: IEventBus;
  private readonly game: FormationService;

  constructor(eventBus: IEventBus, game: FormationService) {
    this.eventBus = eventBus;
    this.game = game;
    eventBus.on(GameEventNames.UI_SetupAction, this.act);
  }

  dispose(): void {
    this.eventBus.off(GameEventNames.UI_SetupAction, this.act);
  }

  private readonly act = ({ action, name }: Asked): void => {
    switch (action) {
      case "list":
        this.list();
        break;
      case "save":
        this.save(name?.trim());
        break;
      case "delete":
        this.remove(name);
        break;
      case "default":
      case "load":
        this.load(name ?? "Balanced");
        break;
    }
  };

  private seat(): Seat {
    const seating = this.game.getSeating();
    return seatOf(seating, this.game.getActiveTeamId() ?? seating.seats[0].team.id);
  }

  private key({ team, index }: Seat): string {
    return `${team.rosterName}:${index === 0 ? "left" : "right"}`;
  }

  private arena(): FormationEntry[] | null {
    if (this.game.getSeating().kind !== "four") return null;
    const positions = seatFormation(this.seat(), activeLayout());
    return [{ name: "Arena", builtIn: true, use: "any", positions }];
  }

  private say(text: string): void {
    this.eventBus.emit(GameEventNames.UI_Notification, text);
  }

  private list(): void {
    const seat = this.seat();
    const isTeam1 = seat.index === 0;
    this.eventBus.emit(GameEventNames.UI_FormationsUpdated, {
      formations: this.arena() ?? this.manager.listAllFormations(this.key(seat), isTeam1),
      isTeam1,
    });
  }

  private save(name: string | undefined): void {
    const seat = this.seat();
    const positions = squaresToSave(seat.team);
    if (this.arena()) this.say("Formations are not saved on the Deathbowl arena.");
    else if (!name) this.say("Give the formation a name first.");
    else if (this.manager.isBuiltIn(name))
      this.say(`"${name}" is a built-in formation — pick another name.`);
    else if (positions.length === 0) this.say("Place some players before saving a formation.");
    else {
      this.manager.saveFormation(this.key(seat), positions, name);
      this.list();
      this.say(`Formation "${name}" saved!`);
    }
  }

  private remove(name: string | undefined): void {
    if (!name || this.manager.isBuiltIn(name)) return;
    if (!this.manager.deleteFormation(this.key(this.seat()), name)) return;
    this.list();
    this.say(`Formation "${name}" deleted.`);
  }

  private saved(seat: Seat, name: string): FormationPosition[] | null {
    const saved = this.manager.loadFormation(this.key(seat), name);
    if (!saved) return null;
    const state = this.game.getState();
    const { team, frame } = seat;
    const available = team.players.filter((player) => canBeSetUp(player, team, state));
    const kicking = state.setup?.kickingTeamId === team.id;
    return fieldSavedFormation({ saved, team, available, frame, kicking });
  }

  private load(name: string): void {
    const seat = this.seat();
    const positions =
      this.arena()?.[0]?.positions ??
      this.saved(seat, name) ??
      this.manager.getFormation(this.key(seat), name, seat.index === 0);
    if (!positions || positions.length === 0) {
      this.say(`No formation named "${name}" for this team.`);
      return;
    }
    const result = this.game.applySetupFormation(seat.team.id, positions);
    this.say(`Formation "${name}" loaded.${detailOf(result)}`);
  }
}
