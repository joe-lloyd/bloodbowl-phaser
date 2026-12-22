import type { Career } from "../../../boundary/career";
import type { ActTwo } from "../../../boundary/careerActTwo";
import type { Drive } from "../drives";
import type { Scene } from "../story";
import { basin } from "./basin";
import { foundry } from "./foundry";
import { monday } from "./monday";
import { gulls } from "./returnGames";
import { pavement } from "./pavement";
import type { StoryKey } from "./calendar";
import { towpath } from "./secondGate";
import { trial } from "./trialDrive";
import { yard } from "./washHouse";

export interface StoryDrive {
  before: (two: ActTwo) => Scene;
  after: (two: ActTwo, outcome: "won" | "lost") => Scene;
  drive: (run: Career, two: ActTwo, call: number) => Drive & { task: string };
  settle: (two: ActTwo, outcome: "won" | "lost", call?: number) => ActTwo;
}

export const stories: Record<StoryKey, StoryDrive> = { trial, basin, foundry, towpath, yard, pavement, monday, gulls };
