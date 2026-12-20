import { prefersReducedMotion } from "./motion";

const defaultStop = 400;
export const pauseChoices = [0, 100, 200, defaultStop, 600, 800];

const block = {
  title: "Block and casualty", scenarioId: "block-injury-casualty", seed: 102,
  button: "Start block", hint: "Roll the dice, choose POW, push left and follow up. League rules add the casualty die.",
};

const pass = {
  scenarioId: "hail-mary-no-intercept", button: "Throw pass",
  hint: "Choose the defender for the interception. Decline any re-rolls.",
};

export const pausePlays = [
  {
    title: "Turn · Run and pass", scenarioId: "lab-pass", seed: 44, button: "Go",
    hint: "The receiver runs clear and the passer steps up. Pick either defender to try the interception.",
  },
  {
    title: "Turn · Run and blitz", scenarioId: "lab-blitz", seed: 102, button: "Go",
    hint: "The carrier runs upfield and a teammate blitzes. Choose POW, push left and follow up.",
  },
  block,
  { ...pass, title: "Dropped catch", seed: 44 },
  { ...pass, title: "Interception", seed: 30 },
];

export type LabPlay = typeof pausePlays[number];

export function playKey(play: LabPlay): string {
  return play.scenarioId.startsWith("lab-") ? play.scenarioId : String(play.seed);
}

export function labSettings() {
  const params = new URLSearchParams(location.search);
  const setting = params.get("pauseLab");
  if (setting === null) return null;
  const duration = setting ? Number(setting) : defaultStop;
  const play = pausePlays.find((item) =>
    item.scenarioId === params.get("scenario") && item.seed === Number(params.get("seed"))
  ) ?? block;
  return { duration: pauseChoices.includes(duration) ? duration : defaultStop, play };
}

export function stopDuration(sceneKey: string): number {
  const lab = sceneKey === "SandboxScene" ? labSettings() : null;
  return lab?.duration ?? (prefersReducedMotion() ? 0 : defaultStop);
}
