import { splitPose, type Cue, type Mood, type Pose } from "../../boundary/direction";
import type { Scene } from "./story";
import { entry } from "./squad";

export function directions(steps: Partial<Record<number, Pose>>) {
  const poses: Partial<Record<number, Cue["cast"][number]["gesture"]>> = {};
  const moods: Partial<Record<number, Mood>> = {};
  for (const [actor, pose] of Object.entries(steps)) {
    if (!pose) continue;
    const action = splitPose(pose);
    poses[Number(actor)] = action.gesture;
    if (action.mood) moods[Number(actor)] = action.mood;
  }
  return { poses, moods };
}

export function perform(words: Scene["words"], page: number, choices: readonly number[]) {
  const line = entry(words, page);
  const moods: typeof line.moods = {};
  for (let i = 0; i <= page; i++) {
    const beat = entry(words, i);
    Object.assign(moods, beat.moods);
    const choice = choices[i];
    const mood = choice === undefined ? undefined : beat.replies?.[choice]?.mood;
    if (mood) moods[beat.speaker] = mood;
  }
  const picked = choices[page];
  const answer = picked === undefined ? undefined : line.replies?.[picked];
  if (!answer) return { line: { ...line, moods }, answered: false };
  const poses: typeof line.poses = { ...line.poses, [line.speaker]: answer.tone ?? "talk" };
  return { line: { ...line, text: answer.reaction, poses, moods }, answered: true };
}
