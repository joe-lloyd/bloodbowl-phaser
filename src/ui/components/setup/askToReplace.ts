import { ask } from "../menu/ask";

export const askToReplace = (body: string): Promise<boolean> =>
  ask({ title: "Replace the saved match?", body, yes: "Replace it", no: "Keep it" });
