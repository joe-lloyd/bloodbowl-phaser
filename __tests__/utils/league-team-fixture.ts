import { z } from "zod";
import { parseJson } from "../../src/boundary/json";
import { getRosterByRosterName } from "../../src/data/RosterTemplates";
import {
  dehydrateTeam,
  hydrateStoredTeam,
} from "../../src/data/persistence/teamPersistence";
import { TeamFactory } from "../../src/game/TeamFactory";
import { stabilizeIds } from "../../src/headless/createHeadlessGame";
import { fixtureValue } from "../../src/testing/fixtureValue";
import { createPlayer } from "../../src/types/Player";
import { RosterName, type Team } from "../../src/types/Team";

export function humanTeamOf(id: string, size: number): Team {
  const built = stabilizeIds(
    TeamFactory.createTestTeam(RosterName.HUMAN, id, 0xcc0000),
    id
  );
  const lineman = getRosterByRosterName(RosterName.HUMAN).playerTemplates[0];
  while (built.players.length < size) {
    built.players.push(
      createPlayer(fixtureValue(lineman), id, built.players.length + 1)
    );
  }
  built.players = built.players.slice(0, size);
  return built;
}

export const reloadTeam = (saved: Team): Team =>
  hydrateStoredTeam(
    parseJson(
      JSON.stringify(dehydrateTeam(saved)),
      z.record(z.string(), z.unknown())
    )
  ).team;
