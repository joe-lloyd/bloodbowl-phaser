import { connectCompetitionsToAuth } from "../competition/deviceCopies";
import { connectDiceLogsToAuth } from "./cloudDiceLog";
import { connectMatchSavePersistenceToAuth } from "./cloudMatchSaveRepository";
import { connectTeamPersistenceToAuth } from "./cloudTeamRepository";

export function connectAccount(): void {
  connectTeamPersistenceToAuth();
  connectMatchSavePersistenceToAuth();
  connectDiceLogsToAuth();
  connectCompetitionsToAuth();
}
