import { defineConfig, configDefaults } from "vitest/config";
import path from "node:path";
import {
  firestoreEmulatorHost,
  underMutationTesting,
} from "./src/boundary/testEnvironment";

const PAGE_TESTS = [
  "**/*.test.tsx",
  "__tests__/campaign/actTwoResume.test.ts",
  "__tests__/campaign/campaign.test.ts",
  "__tests__/campaign/club.test.ts",
  "__tests__/campaign/clubSeasons.test.ts",
  "__tests__/integration/teamAdvancementModes.journey.test.ts",
  "__tests__/integration/teamLifecycleJourneys.test.ts",
  "__tests__/network/computerMatch*.test.ts",
  "__tests__/network/gameTypeMatchStart.test.ts",
  "__tests__/rules/firestoreRules.test.ts",
  "__tests__/rules/onlineCompetitionRules.test.ts",
  "__tests__/rules/openLobbyRules.test.ts",
  "__tests__/unit/TeamPersistence.test.ts",
  "__tests__/unit/competition/clubTournament.test.ts",
  "__tests__/unit/competition/homeLeague.test.ts",
  "__tests__/unit/competition/leagueSeasons.test.ts",
  "__tests__/unit/competition/onlineLeagueSeasons.test.ts",
  "__tests__/unit/competition/leaguePlayOffs.test.ts",
  "__tests__/unit/competition/seasonChange.test.ts",
  "__tests__/unit/competition/teamLocks.test.ts",
  "__tests__/unit/competitionLegacyRead.test.ts",
  "__tests__/unit/competitionPersistence.test.ts",
  "__tests__/unit/competitionResultRecording.test.ts",
  "__tests__/unit/competitionTeamRefs.test.ts",
  "__tests__/unit/competitionWithdrawal.test.ts",
  "__tests__/unit/computerCompetitions.test.ts",
  "__tests__/unit/deleteCompetition.test.ts",
  "__tests__/unit/computerTeamTemplates.test.ts",
  "__tests__/unit/controllers/savedFormations.test.ts",
  "__tests__/unit/gameTypeCompetitions.test.ts",
  "__tests__/unit/fixturePartner.test.ts",
  "__tests__/unit/leagueTreasury.test.ts",
  "__tests__/unit/leagueWinnings.test.ts",
  "__tests__/unit/network/decisionOwner.test.ts",
  "__tests__/unit/persistence/cloudMatchSave.test.ts",
  "__tests__/unit/persistence/cloudTeamSaves.test.ts",
  "__tests__/unit/persistence/teamLibraryGuards.test.ts",
  "__tests__/unit/persistence/competitionDeviceCopies.test.ts",
  "__tests__/unit/persistence/teamLibraryPending.test.ts",
  "__tests__/unit/persistence/teamPersistence.test.ts",
  "__tests__/unit/rules/club.test.ts",
  "__tests__/unit/selfManagedSeason.test.ts",
  "__tests__/unit/sevensRuleset.test.ts",
  "__tests__/unit/skill-catalog.test.ts",
];

const SKIPPED_UNDER_MUTATION = [
  "__tests__/unit/layered/compositor.test.ts",
  "__tests__/unit/layered/portraitBudget.test.tsx",
  "__tests__/unit/venueSidelines.test.ts",
  "__tests__/network/computerMatch*.test.ts",
  "__tests__/network/lockstep*.test.ts",
  "__tests__/network/onlineComputerCoach.test.ts",
  "__tests__/unit/noOdds.test.tsx",
  "__tests__/unit/computerCompetitions.test.ts",
  "__tests__/headless/kickResume.*.test.ts",
  "__tests__/simulation/every-option/**",
  "__tests__/simulation/search.test.ts",
  "__tests__/simulation/lockstep-determinism.test.ts",
];

const EXCLUDED = [
  ...configDefaults.exclude,
  ...(underMutationTesting() ? SKIPPED_UNDER_MUTATION : []),
  "**/.worktrees/**",
  "**/.claude/worktrees/**",
  ...(firestoreEmulatorHost() ? [] : ["__tests__/rules/**"]),
];

export default defineConfig({
  envDir: path.resolve(__dirname, "__tests__/setup"),
  test: {
    globals: true,
    maxWorkers: 2,
    setupFiles: ["./__tests__/setup/vitest-setup.ts"],
    exclude: EXCLUDED,
    projects: [
      {
        extends: true,
        test: { name: "node", environment: "node", exclude: [...EXCLUDED, ...PAGE_TESTS] },
      },
      {
        extends: true,
        test: { name: "jsdom", environment: "jsdom", include: PAGE_TESTS },
      },
    ],
    coverage: {
      provider: "v8",
      reporter: ["text", "json", "html"],
      exclude: [
        "node_modules/",
        "src/test/",
        "**/*.test.ts",
        "**/*.spec.ts",
        "__tests__/mocks/",
        "__tests__/utils/",
        "__tests__/fixtures/",
      ],
    },
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
});
