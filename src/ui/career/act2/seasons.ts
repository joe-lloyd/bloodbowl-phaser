import { fixtureTitle, openSeason } from "./league";

export const nextHomeDate = openSeason.filter(({ home }) => home).map(({ club }) => club.name)[0];

export const seasonSteps = openSeason.flatMap(fixture => {
  const n = String(fixture.round);
  return [
    { id: "6:week:" + n, kind: "week" as const, title: "Week " + n },
    { id: "6:fixture:" + n, kind: "fixture" as const, title: fixtureTitle(fixture), fixture },
  ];
});
