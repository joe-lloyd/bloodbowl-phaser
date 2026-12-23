import { describe, expect, it } from "vitest";
import {
  createComputerTeamFromTemplate,
  getComputerTeamTemplates,
} from "../../src/competition/computerTeamTemplates";
import { SetupValidator } from "../../src/game/validators/SetupValidator";
import { GAME_TYPES, type GameType } from "../../src/game/variants/gameTypes";
import { gameTypeRules } from "../../src/game/variants/gameTypeRules";
import { withMatchFormat } from "../../src/game/variants/activeMatch";
import { HeadlessGame } from "../../src/headless/HeadlessGame";
import { stabilizeIds } from "../../src/headless/createHeadlessGame";
import {
  type Candidate,
  enumerateDecision,
} from "../../src/simulation/candidates";
import { fixtureValue } from "../../src/testing/fixtureValue";
import { playerValue, RosterName, type Team } from "../../src/types/Team";

const placesOf = ({ commands }: Candidate) =>
  commands.filter((command) => command.type === "place-player");

const trollPlaces = (candidates: Candidate[], { players }: Team) => {
  const trolls = new Set(
    players
      .filter((player) => player.positionName === "Trained Troll")
      .map((player) => player.id)
  );
  return candidates.map((candidate) =>
    placesOf(candidate).filter(({ playerId }) => trolls.has(playerId))
  );
};

const trollColumns = (candidates: Candidate[], team: Team) =>
  trollPlaces(candidates, team).map((places) => places.map(({ x }) => x));

const trollRows = (candidates: Candidate[], team: Team) =>
  trollPlaces(candidates, team).map((places) =>
    places.map(({ y }) => y).sort((a, b) => a - b)
  );

const everyComputerTeam = GAME_TYPES.flatMap((gameType) =>
  getComputerTeamTemplates({ gameType }).map(({ id }) => ({ gameType, id }))
);

const teamOf = (templateId: string, gameType: GameType, id: string) =>
  stabilizeIds(createComputerTeamFromTemplate(templateId, { gameType }), id);

async function offered(team: Team, rival: Team, gameType: GameType) {
  const venue = gameTypeRules(gameType).venues[0];
  const game = new HeadlessGame({
    seed: 5,
    teams: [team, rival],
    format: { gameType, venue },
  });
  await game.execute({ type: "start-setup", kickingTeamId: team.id });
  const { candidates: kicking } = await enumerateDecision(game, null);
  const [first] = kicking;
  for (const command of fixtureValue(first).commands) {
    const response = await game.execute(command);
    expect(response.ok).toBe(true);
  }
  const { candidates: receiving } = await enumerateDecision(game, null);
  return { kicking, receiving, venue };
}

const twoTrolls = fixtureValue(
  getComputerTeamTemplates().find(
    ({ rosterName, players }) =>
      rosterName === RosterName.GOBLIN &&
      players.some(([position, count]) => position === "Trained Troll" && count === 2)
  )
).id;

const necromantic = fixtureValue(
  getComputerTeamTemplates().find(
    ({ rosterName }) => rosterName === RosterName.NECROMANTIC_HORROR
  )
).id;

describe("the computer's setups", () => {
  it("stands both Goblin Trolls on the Line of Scrimmage in every setup, kicking or receiving", async () => {
    const team = teamOf(twoTrolls, "sevens", "team1");
    const rival = teamOf(twoTrolls, "sevens", "team2");
    const { kicking, receiving } = await offered(team, rival, "sevens");
    expect(trollColumns(kicking, team)).toEqual(
      Array.from({ length: 6 }, () => [6, 6])
    );
    expect(trollColumns(receiving, rival)).toEqual(
      Array.from({ length: 6 }, () => [13, 13])
    );
  });

  it("kicks from the Blitz line and the Press with the Trolls in the centre", async () => {
    const team = teamOf(twoTrolls, "sevens", "team1");
    const { kicking } = await offered(
      team,
      teamOf(twoTrolls, "sevens", "team2"),
      "sevens"
    );
    const chosen = kicking.filter(({ label }) => /Blitz line|Press/.test(label));
    expect(trollRows(chosen, team)).toEqual([
      [5, 6],
      [5, 6],
    ]);
  });

  it("kicks with a Necromantic team's Werewolves and Ghouls two squares behind a wall of Zombies", async () => {
    const team = teamOf(necromantic, "sevens", "team1");
    const { kicking } = await offered(
      team,
      teamOf(twoTrolls, "sevens", "team2"),
      "sevens"
    );
    const blitzLine = kicking.find(({ label }) => label.includes("Blitz line"));
    const places = placesOf(fixtureValue(blitzLine)).map(({ playerId, x }) => {
      const player = team.players.find(({ id }) => id === playerId);
      return `${fixtureValue(player).positionName} ${String(x)}`;
    });
    expect(places.sort((a, b) => a.localeCompare(b))).toEqual([
      "Ghoul Runner 4",
      "Ghoul Runner 4",
      "Werewolf 4",
      "Werewolf 4",
      "Zombie Lineman 6",
      "Zombie Lineman 6",
      "Zombie Lineman 6",
    ]);
  });

  it("never leaves a pricier player on the bench when it kicks from the Blitz line", async () => {
    const benched: string[] = [];
    for (const { id } of getComputerTeamTemplates()) {
      const team = teamOf(id, "sevens", "team1");
      const { kicking } = await offered(
        team,
        teamOf(twoTrolls, "sevens", "team2"),
        "sevens"
      );
      const blitzLine = kicking.find(({ label }) => label.includes("Blitz line"));
      const playing = new Set(
        placesOf(fixtureValue(blitzLine)).map(({ playerId }) => playerId)
      );
      const cheapest = Math.min(
        ...team.players.filter((p) => playing.has(p.id)).map((p) => playerValue(p))
      );
      benched.push(
        ...team.players
          .filter((p) => !playing.has(p.id) && playerValue(p) > cheapest + 15_000)
          .map((p) => `${id}: ${p.positionName}`)
      );
    }
    expect(benched).toEqual([]);
  });

  it("offers every computer team only legal setups in every game type", async () => {
    const problems: { setup: string; errors: string[] }[] = [];
    for (const { gameType, id } of everyComputerTeam) {
      const team = teamOf(id, gameType, "team1");
      const rival = teamOf(id, gameType, "team2");
      const { kicking, receiving, venue } = await offered(team, rival, gameType);
      const errorsOf = (candidate: Candidate, isTeam1: boolean) => ({
        setup: `${gameType} ${id}: ${candidate.label}`,
        errors: new SetupValidator().validateFormation({
          positions: placesOf(candidate),
          isTeam1,
          availablePlayerCount: team.players.length,
        }).errors,
      });
      withMatchFormat({ gameType, venue }, () => {
        problems.push(
          ...kicking.map((candidate) => errorsOf(candidate, true)),
          ...receiving.map((candidate) => errorsOf(candidate, false))
        );
      });
    }
    expect(problems.filter(({ errors }) => errors.length > 0)).toEqual([]);
    expect(problems.length).toBeGreaterThan(1000);
  });
});
