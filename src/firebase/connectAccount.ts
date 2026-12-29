import { connectCompetitionsToAuth } from "../competition/deviceCopies";
import { connectDiceLogsToAuth } from "./cloudDiceLog";
import { connectMatchSavePersistenceToAuth } from "./cloudMatchSaveRepository";
import { type ConfirmMigration, connectTeamPersistenceToAuth } from "./cloudTeamRepository";

export function connectAccount(confirmMigration: ConfirmMigration): void {
  connectTeamPersistenceToAuth(confirmMigration);
  connectMatchSavePersistenceToAuth();
  connectDiceLogsToAuth();
  connectCompetitionsToAuth();
}
