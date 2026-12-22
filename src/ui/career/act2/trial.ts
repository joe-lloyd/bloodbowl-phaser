import type { ActTwo, ClubPlayer } from "../../../boundary/careerActTwo";
import { RosterName as R } from "../../../types/Team";
import { recruit } from "../squad";
import { exchange, me, type Line, type Scene } from "../story";
import { portraits } from "./portraits";

export const trialTitle = "The spring trial";
export const trialTurns = 3;
export type TrialCall = "tam" | "captain";
const trialGround = 0;
const { ash, tam: rookie } = portraits;

export const tam: ClubPlayer = {
  id: "cast:tam", name: "Tam", number: 9, roster: R.HUMAN, cast: "tam", position: recruit(R.HUMAN).positionName,
  spp: 0, advancements: 0, skills: [], promoted: false, out: 0,
};

export function trialists({ club }: Pick<ActTwo, "club">) {
  const fit = club.filter(player => player.out === 0 && player.cast !== "tam");
  const captain = fit.find(player => player.cast === "ash") ?? fit[0];
  return { captain, partner: fit.find(player => player !== captain) };
}

export function signTam(two: ActTwo): ActTwo {
  if (two.flags.tam) return two;
  return { ...two, club: [...two.club, tam], flags: { ...two.flags, tam: "signed" } };
}

function scene(...lines: Line[]): Scene {
  return { title: trialTitle, words: exchange(trialGround, [me, ash, rookie], ...lines), task: "", answers: [] };
}

export function beforeTrial(two: ActTwo): Scene {
  const { captain } = trialists(two);
  const name = captain?.name ?? "";
  const close = captain?.cast === "ash" ? "Stay on my shoulder, kid. When I go down, it’s yours." : "Stay close, Tam. When " + name + " goes down, it’s yours.";
  return scene(
    [ash, "Forty turned up. Thirty came for the soup.", { [rookie]: "off", [ash]: "lean" }],
    [me, "And the other ten?", { [rookie]: "off" }],
    [ash, "Nine are still running laps. Nobody told them to stop. The tenth is her.", { [ash]: "nod" }],
    [rookie, "Tam. I was on the bench. You said show you what I see.", { [rookie]: "hop" }],
    [me, "Go on, then. What do you see?", { [me]: "lean" }],
    [rookie, "Their big one’s only done up one boot.", { [rookie]: "lean" }],
    [ash, "Shirt’s borrowed. No number on it yet. Three turns against the Penny regulars. Who takes the ball, Coach?", { [ash]: "fired" }, undefined, [
      { label: "Tam takes it.", reaction: "You heard. Ball’s yours. Mind the boot.", tone: "nod" },
      { label: name + " takes it.", reaction: close, tone: "lean" },
    ]],
  );
}

const thanks: Record<"won" | "lost", Line[]> = {
  won: [
    [rookie, "Was that all right?", { [rookie]: "hop" }],
    [ash, "She asked if that was all right.", { [ash]: "startle" }],
    [me, "Shirt nine. Every time you go down, shout it. I’ll count you back in.", { [me]: "nod" }],
  ],
  lost: [
    [rookie, "I saw the gap. I just got there after it shut.", { [rookie]: "sink" }],
    [me, "There are nine more out there, still running."],
    [ash, "Nine who ran where I pointed. She ran where the gap was. I want her.", { [ash]: "fired" }],
    [me, "Shirt nine, then. Every time you go down, shout it. I’ll count you back in.", { [me]: "nod" }],
  ],
};

export function afterTrial(two: ActTwo, outcome: "won" | "lost"): Scene {
  const promise = two.club.some(player => player.cast === "ash") ? "I’ll count her. You count me." : "I’ll find a nine with both sleeves.";
  return scene(
    ...thanks[outcome],
    [rookie, "Nine!", { [rookie]: "hop" }],
    [ash, promise, { [ash]: "nod" }],
  );
}
