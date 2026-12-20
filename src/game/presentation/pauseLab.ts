export const pauseChoices = [0, 100, 200, 400, 600, 800];

const block = { title: "Block and casualty", scenarioId: "block-injury-casualty", seed: 102 };

export const pausePlays = [
  block,
  { title: "Dropped catch", scenarioId: "hail-mary-no-intercept", seed: 44 },
  { title: "Interception", scenarioId: "hail-mary-no-intercept", seed: 30 },
];

export function labSettings() {
  const params = new URLSearchParams(location.search);
  if (!params.has("pauseLab")) return null;
  const duration = Number(params.get("pauseLab"));
  const play = pausePlays.find((item) =>
    item.scenarioId === params.get("scenario") && item.seed === Number(params.get("seed"))
  ) ?? block;
  return { duration: pauseChoices.includes(duration) ? duration : 200, play };
}
